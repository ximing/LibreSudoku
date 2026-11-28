package com.kaajjo.libresudoku.ui.game

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.viewModelScope
import com.kaajjo.libresudoku.core.audio.GameSoundEffect
import com.kaajjo.libresudoku.core.qqwing.GameDifficulty
import com.kaajjo.libresudoku.core.qqwing.GameType
import com.kaajjo.libresudoku.core.qqwing.advanced_hint.AdvancedHintSettings
import com.kaajjo.libresudoku.data.database.model.SavedGame
import com.kaajjo.libresudoku.data.database.model.SudokuBoard
import com.kaajjo.libresudoku.data.datastore.AppSettingsManager
import com.kaajjo.libresudoku.data.datastore.ThemeSettingsManager
import com.kaajjo.libresudoku.domain.repository.BoardRepository
import com.kaajjo.libresudoku.domain.repository.RecordRepository
import com.kaajjo.libresudoku.domain.repository.SavedGameRepository
import com.kaajjo.libresudoku.domain.usecase.board.GetBoardUseCase
import com.kaajjo.libresudoku.domain.usecase.board.UpdateBoardUseCase
import com.kaajjo.libresudoku.domain.usecase.record.GetAllRecordsUseCase
import com.kaajjo.libresudoku.ui.game.components.ToolBarItem
import com.kaajjo.libresudoku.ui.game.models.GameSettings
import com.kaajjo.libresudoku.ui.game.models.GameUiEvent
import com.kaajjo.libresudoku.ui.game.models.GameUiSideEffect
import io.mockk.*
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.test.*
import org.junit.After
import org.junit.Before
import org.junit.Assert.*
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class GameFeedbackHooksTest {
    private val dispatcher = StandardTestDispatcher()
    private val boardRepository = mockk<BoardRepository>(relaxed = true)
    private val savedGameRepository = mockk<SavedGameRepository>(relaxed = true)
    private val recordRepository = mockk<RecordRepository>(relaxed = true)
    private val appSettings = mockk<AppSettingsManager>()
    private val themeSettings = mockk<ThemeSettingsManager>()
    private val models = mutableListOf<GameViewModel>()
    private var saved: SavedGame? = null

    @Before fun setUp() {
        Dispatchers.setMain(dispatcher)
        coEvery { savedGameRepository.get(42L) } answers { saved }
        coEvery { savedGameRepository.insert(any<SavedGame>()) } answers { saved = firstArg(); 42L }
        coEvery { savedGameRepository.update(any()) } answers { saved = firstArg() }
        every { recordRepository.getAll(any(), any()) } returns flowOf(emptyList())
        coEvery { appSettings.markDailyCompleted(any()) } just Runs
    }
    @After fun tearDown() { models.forEach { it.viewModelScope.cancel() }; Dispatchers.resetMain() }

    private fun gameTest(block: suspend TestScope.() -> Unit) = runTest(dispatcher) {
        try { block() } finally { models.forEach { it.viewModelScope.cancel() } }
    }
    private fun TestScope.load(
        holes: Set<Int> = setOf(0, 1, 9, 10, 80),
        settings: GameSettings = GameSettings(inputMethod = 0, remainingUse = false, mistakesLimit = false, mistakesMethod = 2),
        daily: Pair<String, Long>? = null
    ): Pair<GameViewModel, MutableList<GameUiSideEffect>> {
        stubSettings(settings)
        every { appSettings.dailyChallengeEntry } returns flowOf(daily)
        val initial = SOLUTION.mapIndexed { index, digit -> if (index in holes) '0' else digit }.joinToString("")
        coEvery { boardRepository.get(42L) } returns SudokuBoard(
            uid = 42L, initialBoard = initial, solvedBoard = SOLUTION,
            difficulty = GameDifficulty.Easy, type = GameType.Default9x9
        )
        val vm = GameViewModel(
            savedGameRepository, appSettings, recordRepository, UpdateBoardUseCase(boardRepository),
            GetBoardUseCase(boardRepository), themeSettings,
            SavedStateHandle(mapOf("gameUid" to 42L, "playedBefore" to false)), GetAllRecordsUseCase(recordRepository), io.mockk.mockk(relaxed = true)
        ).also(models::add)
        val effects = mutableListOf<GameUiSideEffect>()
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { vm.effect.toList(effects) }
        vm.sendEvent(GameUiEvent.ScreenResumed)
        runCurrent()
        assertFalse(vm.uiState.value.isLoading)
        assertFalse(vm.uiState.value.loadError)
        assertTrue(vm.uiState.value.gamePlaying)
        return vm to effects
    }
    private fun GameViewModel.place(value: Int = 5) {
        if (uiState.value.settings.inputMethod == 1) {
            sendEvent(GameUiEvent.NumberTapped(value)); sendEvent(GameUiEvent.CellTapped(0, 0))
        } else {
            sendEvent(GameUiEvent.CellTapped(0, 0)); sendEvent(GameUiEvent.NumberTapped(value))
        }
    }
    private fun List<GameUiSideEffect>.sounds() = filterIsInstance<GameUiSideEffect.PlaySound>().map { it.effect }

    @Test fun loadAndSelectionHaveNoMoveFeedback() = gameTest {
        val (vm, effects) = load()
        vm.sendEvent(GameUiEvent.CellTapped(0, 0)); runCurrent()
        assertTrue(effects.isEmpty())
    }
    @Test fun validPlacementPopsAndPlaysPlace() = gameTest {
        val (vm, effects) = load(); vm.place(); runCurrent()
        assertTrue(GameUiSideEffect.CellPlacedPop(0, 0) in effects)
        assertEquals(listOf(GameSoundEffect.PLACE), effects.sounds())
        assertTrue(effects.filterIsInstance<GameUiSideEffect.UnitsCompletedWave>().isEmpty())
    }
    @Test fun digitFirstPlacementUsesTheSameFeedback() = gameTest {
        val (vm, effects) = load(settings = GameSettings(inputMethod = 1, remainingUse = false))
        vm.sendEvent(GameUiEvent.NumberTapped(5)); vm.sendEvent(GameUiEvent.CellTapped(0, 0)); runCurrent()
        assertTrue(GameUiSideEffect.CellPlacedPop(0, 0) in effects)
        assertEquals(listOf(GameSoundEffect.PLACE), effects.sounds())
    }
    @Test fun soundDisabledKeepsAnimationAndHaptics() = gameTest {
        val (vm, effects) = load(holes = setOf(0, 9, 10), settings = GameSettings(soundEffectsEnabled = false))
        vm.place(); runCurrent()
        assertTrue(effects.sounds().isEmpty())
        assertTrue(GameUiSideEffect.CellPlacedPop(0, 0) in effects)
        assertTrue(GameUiSideEffect.CelebrationHaptic in effects)
        assertEquals(1, effects.filterIsInstance<GameUiSideEffect.UnitsCompletedWave>().size)
    }
    @Test fun soundPreferenceUpdatesDuringPlay() = gameTest {
        val (vm, effects) = load()
        val preference = MutableStateFlow(true)
        // A second model observes a live preference from its initial collection.
        every { appSettings.soundEffectsEnabled } returns preference
        val live = GameViewModel(savedGameRepository, appSettings, recordRepository, UpdateBoardUseCase(boardRepository),
            GetBoardUseCase(boardRepository), themeSettings, SavedStateHandle(mapOf("gameUid" to 42L, "playedBefore" to false)),
            GetAllRecordsUseCase(recordRepository), io.mockk.mockk(relaxed = true)).also(models::add)
        val liveEffects = mutableListOf<GameUiSideEffect>()
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { live.effect.toList(liveEffects) }
        live.sendEvent(GameUiEvent.ScreenResumed); runCurrent()
        preference.value = false; runCurrent(); live.place(); runCurrent()
        assertFalse(live.uiState.value.settings.soundEffectsEnabled)
        assertTrue(liveEffects.sounds().isEmpty())
        assertTrue(GameUiSideEffect.CellPlacedPop(0, 0) in liveEffects)
        assertTrue(effects.isEmpty()); assertTrue(vm.uiState.value.gamePlaying)
    }
    @Test fun manualDraftAddAndToggleBothPlayDraft() = gameTest {
        val (vm, effects) = load()
        vm.sendEvent(GameUiEvent.CellTapped(0, 0)); vm.sendEvent(GameUiEvent.ToolbarClicked(ToolBarItem.Note))
        vm.sendEvent(GameUiEvent.NumberTapped(5)); vm.sendEvent(GameUiEvent.NumberTapped(5)); runCurrent()
        assertEquals(listOf(GameSoundEffect.DRAFT, GameSoundEffect.DRAFT), effects.sounds())
        assertTrue(effects.filterIsInstance<GameUiSideEffect.CellPlacedPop>().isEmpty())
        assertEquals(0, vm.uiState.value.gameBoard[0][0].value)
    }
    @Test fun erasingAValuePlaysOnlyErase() = gameTest {
        val (vm, effects) = load(); vm.place(); runCurrent(); effects.clear()
        vm.sendEvent(GameUiEvent.ToolbarClicked(ToolBarItem.Remove)); runCurrent()
        assertEquals(listOf(GameSoundEffect.ERASE), effects.sounds())
        assertTrue(effects.filterIsInstance<GameUiSideEffect.CellPlacedPop>().isEmpty())
    }
    @Test fun clearingOnlyNotesPlaysErase() = gameTest {
        val (vm, effects) = load()
        vm.sendEvent(GameUiEvent.CellTapped(0, 0)); vm.sendEvent(GameUiEvent.ToolbarClicked(ToolBarItem.Note))
        vm.sendEvent(GameUiEvent.NumberTapped(5)); runCurrent(); effects.clear()
        vm.sendEvent(GameUiEvent.ClearNotes); runCurrent()
        assertEquals(listOf(GameSoundEffect.ERASE), effects.sounds())
    }
    @Test fun undoAndRedoDoNotReplayPlacementOrCompletion() = gameTest {
        val (vm, effects) = load(); vm.place(); runCurrent(); effects.clear()
        vm.sendEvent(GameUiEvent.ToolbarClicked(ToolBarItem.Undo)); vm.sendEvent(GameUiEvent.ToolbarClicked(ToolBarItem.Redo)); runCurrent()
        assertEquals(listOf(GameSoundEffect.ERASE, GameSoundEffect.ERASE), effects.sounds())
        assertTrue(effects.filterIsInstance<GameUiSideEffect.CellPlacedPop>().isEmpty())
        assertTrue(effects.filterIsInstance<GameUiSideEffect.UnitsCompletedWave>().isEmpty())
    }
    @Test fun restartDoesNotPlayMoveFeedback() = gameTest {
        val (vm, effects) = load(); vm.place(); runCurrent(); effects.clear()
        vm.sendEvent(GameUiEvent.ShowRestartDialog); vm.sendEvent(GameUiEvent.ConfirmRestart); runCurrent()
        assertEquals(listOf(GameUiSideEffect.GameRestarted), effects)
    }
    @Test fun completedRowEmitsOneWaveAndUnitSound() = gameTest {
        val (vm, effects) = load(holes = setOf(0, 9, 10)); vm.place(); runCurrent()
        val wave = effects.filterIsInstance<GameUiSideEffect.UnitsCompletedWave>().single()
        assertEquals((0..8).map { 0 to it }, wave.cells)
        assertEquals(0, wave.originRow); assertEquals(0, wave.originCol)
        assertEquals(listOf(GameSoundEffect.UNIT_COMPLETE), effects.sounds())
        assertTrue(GameUiSideEffect.CelebrationHaptic in effects)
    }
    @Test fun victoryOverridesUnitSoundAndMarksMatchingDailyOnce() = gameTest {
        val (vm, effects) = load(holes = setOf(0), daily = "2026-11-27" to 42L)
        vm.place(); runCurrent()
        vm.sendEvent(GameUiEvent.ScreenPaused); vm.sendEvent(GameUiEvent.ScreenResumed); runCurrent()
        assertEquals(listOf(GameSoundEffect.VICTORY), effects.sounds())
        assertTrue(GameUiSideEffect.CelebrationHaptic in effects)
        assertTrue(GameUiSideEffect.CellPlacedPop(0, 0) in effects)
        assertTrue(effects.filterIsInstance<GameUiSideEffect.UnitsCompletedWave>().isEmpty())
        coVerify(exactly = 1) { appSettings.markDailyCompleted("2026-11-27") }
        coVerify(exactly = 1) { recordRepository.insert(any<com.kaajjo.libresudoku.data.database.model.Record>()) }
    }
    @Test fun victoryDoesNotCompleteAnUnrelatedDaily() = gameTest {
        val (vm, effects) = load(holes = setOf(0), daily = "2026-11-28" to 99L); vm.place(); runCurrent()
        assertEquals(listOf(GameSoundEffect.VICTORY), effects.sounds())
        coVerify(exactly = 0) { appSettings.markDailyCompleted(any()) }
    }
    @Test fun giveUpHasNoVictoryOrDailyCompletion() = gameTest {
        val (vm, effects) = load(daily = "2026-11-28" to 42L)
        vm.sendEvent(GameUiEvent.ShowGiveUpDialog); vm.sendEvent(GameUiEvent.ConfirmGiveUp); runCurrent()
        assertTrue(vm.uiState.value.giveUp)
        assertTrue(effects.sounds().isEmpty())
        coVerify(exactly = 0) { appSettings.markDailyCompleted(any()) }
    }
    @Test fun mistakeShakesEnteredCellAndLostHeart() = gameTest {
        val (vm, effects) = load(settings = GameSettings(mistakesLimit = true, mistakesMethod = 2))
        vm.place(3); runCurrent()
        assertTrue(GameUiSideEffect.CellMistakeShake(0, 0, 2) in effects)
        assertTrue(GameUiSideEffect.ErrorHaptic in effects)
        assertEquals(listOf(GameSoundEffect.MISTAKE), effects.sounds())
        assertTrue(effects.filterIsInstance<GameUiSideEffect.CellPlacedPop>().isEmpty())
    }
    @Test fun unlimitedMistakesDoNotAnimateALostHeart() = gameTest {
        val (vm, effects) = load(); vm.place(3); runCurrent()
        assertTrue(GameUiSideEffect.CellMistakeShake(0, 0, null) in effects)
    }
    @Test fun finalMistakeShakesHeartZeroWithoutDailyCompletion() = gameTest {
        val (vm, effects) = load(settings = GameSettings(inputMethod = 0, mistakesLimit = true, mistakesMethod = 2), daily = "2026-11-28" to 42L)
        vm.sendEvent(GameUiEvent.CellTapped(0, 0))
        listOf(3, 4, 6).forEach { vm.sendEvent(GameUiEvent.NumberTapped(it)) }; runCurrent()
        assertTrue(GameUiSideEffect.CellMistakeShake(0, 0, 0) in effects)
        assertTrue(vm.uiState.value.endGame); assertTrue(vm.uiState.value.giveUp)
        assertEquals(List(3) { GameSoundEffect.MISTAKE }, effects.sounds())
        coVerify(exactly = 0) { appSettings.markDailyCompleted(any()) }
    }
    @Test fun regularHintUsesPlacementFeedback() = gameTest {
        val (vm, effects) = load()
        vm.sendEvent(GameUiEvent.CellTapped(0, 0)); vm.sendEvent(GameUiEvent.ToolbarClicked(ToolBarItem.Hint)); runCurrent()
        assertTrue(GameUiSideEffect.CellPlacedPop(0, 0) in effects)
        assertEquals(listOf(GameSoundEffect.PLACE), effects.sounds())
    }
    @Test fun autosavesDoNotReplayMoveFeedback() = gameTest {
        val (vm, effects) = load(); vm.place(); runCurrent(); effects.clear()
        advanceTimeBy(1100); runCurrent()
        assertTrue(effects.isEmpty())
    }
    @Test fun correctionPopsWithoutAnotherErrorEffect() = gameTest {
        val (vm, effects) = load(); vm.place(3); runCurrent(); effects.clear()
        vm.sendEvent(GameUiEvent.NumberTapped(5)); runCurrent()
        assertEquals(listOf(GameSoundEffect.PLACE), effects.sounds())
        assertTrue(GameUiSideEffect.CellPlacedPop(0, 0) in effects)
        assertTrue(effects.filterIsInstance<GameUiSideEffect.CellMistakeShake>().isEmpty())
    }

    @Test fun advancedHintUsesTheSamePopAndCompletionRouting() = gameTest {
        val (vm, effects) = load(holes = setOf(0, 1), settings = GameSettings(inputMethod = 0, remainingUse = false, advancedHintEnabled = true))
        vm.sendEvent(GameUiEvent.RequestAdvancedHint); runCurrent()
        val hint = withContext(Dispatchers.Default) {
            withTimeout(5000) { vm.uiState.first { !it.advancedHintLoading && it.advancedHintData != null }.advancedHintData!! }
        }
        vm.sendEvent(GameUiEvent.ApplyAdvancedHint); runCurrent()
        assertTrue(GameUiSideEffect.CellPlacedPop(hint.targetCell.row, hint.targetCell.col) in effects)
        assertEquals(listOf(GameSoundEffect.UNIT_COMPLETE), effects.sounds())
        assertFalse(vm.uiState.value.advancedHintMode)
    }
    @Test fun digitFirstLongPressDraftHasNoPlacementFeedback() = gameTest {
        val (vm, effects) = load(settings = GameSettings(inputMethod = 1, remainingUse = false))
        vm.sendEvent(GameUiEvent.NumberTapped(5)); vm.sendEvent(GameUiEvent.CellTapped(0, 0, longTap = true)); runCurrent()
        assertEquals(listOf(GameSoundEffect.DRAFT), effects.sounds())
        assertTrue(effects.filterIsInstance<GameUiSideEffect.CellPlacedPop>().isEmpty())
        assertEquals(1, vm.uiState.value.notes.size)
    }
    @Test fun mutedVictoryStillCompletesDailyAndCelebratesHaptically() = gameTest {
        val (vm, effects) = load(holes = setOf(0), settings = GameSettings(inputMethod = 0, soundEffectsEnabled = false), daily = "2026-11-28" to 42L)
        vm.place(); runCurrent()
        assertTrue(effects.sounds().isEmpty())
        assertTrue(GameUiSideEffect.CelebrationHaptic in effects)
        coVerify(exactly = 1) { appSettings.markDailyCompleted("2026-11-28") }
    }

    private fun stubSettings(settings: GameSettings) {
        every { appSettings.soundEffectsEnabled } returns flowOf(settings.soundEffectsEnabled)
        every { appSettings.dailyChallengeEntry } returns flowOf(null)
        every { appSettings.firstGame } returns flowOf(settings.firstGame)
        every { appSettings.fontSize } returns flowOf(settings.fontSize)
        every { appSettings.keepScreenOn } returns flowOf(settings.keepScreenOn)
        every { appSettings.remainingUse } returns flowOf(settings.remainingUse)
        every { appSettings.timerEnabled } returns flowOf(settings.timerEnabled)
        every { appSettings.highlightIdentical } returns flowOf(settings.identicalHighlight)
        every { appSettings.highlightMistakes } returns flowOf(settings.mistakesMethod)
        every { appSettings.positionLines } returns flowOf(settings.positionLines)
        every { themeSettings.boardCrossHighlight } returns flowOf(settings.crossHighlight)
        every { appSettings.funKeyboardOverNumbers } returns flowOf(settings.funKeyboardOverNum)
        every { appSettings.mistakesLimit } returns flowOf(settings.mistakesLimit)
        every { appSettings.autoEraseNotes } returns flowOf(settings.autoEraseNotes)
        every { appSettings.resetTimerEnabled } returns flowOf(settings.resetTimerOnRestart)
        every { appSettings.hintsDisabled } returns flowOf(settings.disableHints)
        every { appSettings.inputMethod } returns flowOf(settings.inputMethod)
        every { appSettings.advancedHintEnabled } returns flowOf(settings.advancedHintEnabled)
        every { appSettings.advancedHintSettings } returns flowOf(AdvancedHintSettings())
    }


    private companion object {
        const val SOLUTION = "534678912672195348198342567859761423426853791713924856961537284287419635345286179"
    }
}
