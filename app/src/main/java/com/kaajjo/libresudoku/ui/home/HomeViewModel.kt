package com.kaajjo.libresudoku.ui.home

import android.util.Log
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.kaajjo.libresudoku.core.cloud.CloudSyncRepository
import com.kaajjo.libresudoku.core.daily.DailyChallengeGenerator
import com.kaajjo.libresudoku.core.daily.DailyChallengeStreak
import com.kaajjo.libresudoku.core.qqwing.GameDifficulty
import com.kaajjo.libresudoku.core.qqwing.GameType
import com.kaajjo.libresudoku.ui.components.generation.GenerationSession
import com.kaajjo.libresudoku.core.utils.SudokuParser
import com.kaajjo.libresudoku.data.database.model.SudokuBoard
import com.kaajjo.libresudoku.data.database.model.SavedGame
import com.kaajjo.libresudoku.data.datastore.AppSettingsManager
import com.kaajjo.libresudoku.domain.repository.BoardRepository
import com.kaajjo.libresudoku.domain.repository.SavedGameRepository
import com.kaajjo.libresudoku.ui.components.calculateBoardCompletion
import com.kaajjo.libresudoku.ui.components.generation.GenerationState
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.time.LocalDate
import javax.inject.Inject

data class HomePlayerSummary(val completedGamesCount: Int = 0, val currentWinStreak: Int = 0)

enum class DailyChallengeStatus { NotStarted, InProgress, GaveUp, Completed }

data class DailyChallengeUiState(
    val date: LocalDate,
    val difficulty: GameDifficulty,
    val status: DailyChallengeStatus = DailyChallengeStatus.NotStarted,
    val boardUid: Long? = null,
    val progress: Float = 0f,
    val dailyStreak: Int = 0
)

data class DailyNavigationTarget(val boardUid: Long, val playedBefore: Boolean)


@HiltViewModel
class HomeViewModel
@Inject constructor(
    private val appSettingsManager: AppSettingsManager,
    private val boardRepository: BoardRepository,
    private val savedGameRepository: SavedGameRepository,
    cloudSyncRepository: CloudSyncRepository
) : ViewModel() {
    val cloudSession = cloudSyncRepository.sessionState
    private val today = MutableStateFlow(LocalDate.now())
    private val savedGames = savedGameRepository.getAll()
        .stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())

    val playerSummary = savedGames.map { games ->
        val wins = games.count { it.completed && !it.giveUp && !it.canContinue }
        // Mirror StatisticsViewModel's reset rules, in chronological finish order.
        val streak = games.filter { it.completed }
            .sortedWith(compareBy<SavedGame> { it.finishedAt ?: it.lastPlayed ?: it.startedAt }.thenBy { it.uid })
            .fold(0) { count, game -> if (!game.giveUp && !game.canContinue) count + 1 else 0 }
        HomePlayerSummary(wins, streak)
    }.stateIn(viewModelScope, SharingStarted.Eagerly, HomePlayerSummary())

    val dailyChallenge = combine(
        today,
        appSettingsManager.dailyChallengeEntry,
        appSettingsManager.dailyCompletedDates,
        savedGames,
        boardRepository.getAll()
    ) { date, entry, completedDates, games, boards ->
        val boardUid = entry?.takeIf { it.first == date.toString() }?.second
        val board = boards.firstOrNull { it.uid == boardUid }
        val game = games.firstOrNull { it.uid == board?.uid }
        val won = game?.let { it.completed && !it.giveUp && !it.canContinue } == true
        val gaveUp = game?.giveUp == true && game.completed
        val effectiveCompletedDates = if (won) completedDates + date.toString() else completedDates
        val completed = date.toString() in effectiveCompletedDates
        DailyChallengeUiState(
            date = date,
            difficulty = board?.difficulty ?: DailyChallengeGenerator.difficultyForDate(date),
            status = when {
                completed -> DailyChallengeStatus.Completed
                gaveUp -> DailyChallengeStatus.GaveUp
                board != null -> DailyChallengeStatus.InProgress
                else -> DailyChallengeStatus.NotStarted
            },
            boardUid = board?.uid,
            progress = if (completed) 1f else calculateBoardCompletion(game?.currentBoard ?: board?.initialBoard.orEmpty()),
            dailyStreak = DailyChallengeStreak.calculateDailyStreak(effectiveCompletedDates, date)
        )
    }.stateIn(
        viewModelScope, SharingStarted.Eagerly,
        DailyChallengeUiState(today.value, DailyChallengeGenerator.difficultyForDate(today.value))
    )

    private var dailyGenerationDate = today.value
    private var dailyLaunchJob: Job? = null
    private val dailyPersistence = Mutex()
    private val mutableDailyNavigationTarget = MutableStateFlow<DailyNavigationTarget?>(null)
    val dailyNavigationTarget = mutableDailyNavigationTarget.asStateFlow()
    val dailyGeneration = GenerationSession(
        viewModelScope,
        generate = { _, _ ->
            val date = dailyGenerationDate
            withContext(Dispatchers.Default) { DailyChallengeGenerator.generateForDate(date) }
        },
        onError = { Log.e(TAG, "Unable to generate or save the daily challenge", it) }
    )

    init {
        viewModelScope.launch {
            while (true) {
                delay(60_000)
                refreshDailyChallengeDate()
            }
        }
    }

    fun refreshDailyChallengeDate() {
        today.value = LocalDate.now()
    }

    fun startOrResumeDailyChallenge() {
        if (dailyLaunchJob?.isActive == true || dailyGeneration.state.value != GenerationState.Idle ||
            generation.state.value != GenerationState.Idle || mutableDailyNavigationTarget.value != null
        ) return
        refreshDailyChallengeDate()
        val date = today.value
        dailyLaunchJob = viewModelScope.launch {
            val existingBoard = dailyPersistence.withLock { findDailyBoard(date) }
            if (existingBoard != null) {
                mutableDailyNavigationTarget.value = DailyNavigationTarget(existingBoard.uid, playedBefore = true)
                return@launch
            }
            dailyGenerationDate = date
            var storedUid: Long? = null
            // Unspecified accepts the generator's deterministic, fully rated fallback tier.
            dailyGeneration.start(GameType.Default9x9, GameDifficulty.Unspecified) { result ->
                val target = dailyPersistence.withLock {
                    // Finish recording a saved board even if cancellation arrives between the two stores.
                    withContext(NonCancellable + Dispatchers.IO) {
                        val existing = findDailyBoard(date)
                        if (existing != null) {
                            DailyNavigationTarget(existing.uid, playedBefore = true)
                        } else {
                            if (storedUid == null) {
                                val parser = SudokuParser()
                                storedUid = boardRepository.insert(
                                    SudokuBoard(
                                        uid = 0,
                                        initialBoard = parser.boardToString(result.puzzle),
                                        solvedBoard = parser.boardToString(result.solution),
                                        difficulty = result.difficulty,
                                        type = GameType.Default9x9,
                                        ratingMetadata = result.ratingMetadata
                                    )
                                )
                            }
                            val uid = checkNotNull(storedUid)
                            appSettingsManager.setDailyChallengeEntry(date.toString(), uid)
                            DailyNavigationTarget(uid, playedBefore = false)
                        }
                    }
                }
                mutableDailyNavigationTarget.value = target
            }
        }
    }

    fun consumeDailyNavigationTarget() {
        mutableDailyNavigationTarget.value = null
        dailyGeneration.cancel()
    }

    private suspend fun findDailyBoard(date: LocalDate): SudokuBoard? {
        val entry = appSettingsManager.dailyChallengeEntry.first()
            ?.takeIf { it.first == date.toString() } ?: return null
        // A stale preference after deletion must not navigate to a missing board.
        return withContext(Dispatchers.IO) {
            // The generated Room DAO returns null for an empty cursor despite its Kotlin signature.
            val board: SudokuBoard? = boardRepository.get(entry.second)
            board
        }
    }

    val lastSavedGame = savedGameRepository.getLast()
        .stateIn(viewModelScope, SharingStarted.Eagerly, null)

    private val lastGamesLimit = 5
    val lastGames = savedGameRepository.getLastPlayable(limit = lastGamesLimit)
        .stateIn(viewModelScope, SharingStarted.Eagerly, emptyMap())

    var insertedBoardUid = -1L

    private val difficulties = listOf(
        GameDifficulty.Easy,
        GameDifficulty.Moderate,
        GameDifficulty.Hard,
        GameDifficulty.Challenge,
    )

    private val types = listOf(
        GameType.Default9x9,
        GameType.Default6x6,
        GameType.Default12x12,
        GameType.Killer9x9,
        GameType.Killer12x12,
        GameType.Killer6x6
    )

    val availableDifficulties: List<GameDifficulty> = difficulties
    val availableTypes: List<GameType> = types

    val lastSelectedGameDifficultyType = appSettingsManager.lastSelectedGameDifficultyType
    val saveSelectedGameDifficultyType = appSettingsManager.saveSelectedGameDifficultyType

    var selectedDifficulty by mutableStateOf(difficulties.first())
    var selectedType by mutableStateOf(types.first())

    val generation = GenerationSession(viewModelScope, onError = { exception ->
        Log.e(TAG, "Unable to generate or save a Sudoku puzzle", exception)
    })

    fun startGame() {
        if (dailyLaunchJob?.isActive == true || dailyGeneration.state.value != GenerationState.Idle ||
            mutableDailyNavigationTarget.value != null
        ) return
        val type = selectedType
        val difficulty = selectedDifficulty
        val previousGame = lastSavedGame.value
        var storedUid: Long? = null
        generation.start(type, difficulty) { result ->
            check(result.solutionCount == 1) { "Generated puzzle is not unique" }
            // A save retry must not insert a second board if updating the previous game failed.
            if (storedUid == null) {
                val board = withContext(Dispatchers.Default) {
                    val parser = SudokuParser()
                    SudokuBoard(
                        uid = 0,
                        initialBoard = parser.boardToString(result.puzzle),
                        solvedBoard = parser.boardToString(result.solution),
                        difficulty = result.difficulty,
                        type = type,
                        killerCages = result.killerCages?.let(parser::killerSudokuCagesToString),
                        ratingMetadata = result.ratingMetadata
                    )
                }
                if (appSettingsManager.saveSelectedGameDifficultyType.first()) {
                    appSettingsManager.setLastSelectedGameDifficultyType(
                        difficulty = result.difficulty,
                        type = type
                    )
                }
                storedUid = withContext(Dispatchers.IO) { boardRepository.insert(board) }
            }
            if (previousGame != null && !previousGame.completed) {
                withContext(Dispatchers.IO) {
                    savedGameRepository.update(previousGame.copy(completed = true, canContinue = true))
                }
            }
            insertedBoardUid = checkNotNull(storedUid)
            selectedDifficulty = result.difficulty
        }
    }

    fun selectDifficulty(difficulty: GameDifficulty) {
        if (difficulty in difficulties) {
            selectedDifficulty = difficulty
        }
    }

    fun selectType(type: GameType) {
        if (type in types) {
            selectedType = type
        }
    }

    fun changeDifficulty(diff: Int) {
        val indexToSet = difficulties.indexOf(selectedDifficulty) + diff
        if (indexToSet >= 0 && indexToSet < difficulties.count()) {
            selectedDifficulty = difficulties[indexToSet]
        }
    }

    fun changeType(diff: Int) {
        val indexToSet = types.indexOf(selectedType) + diff
        if (indexToSet >= 0 && indexToSet < types.count()) {
            selectedType = types[indexToSet]
        }
    }

    private companion object {
        const val TAG = "HomeViewModel"
    }
}
