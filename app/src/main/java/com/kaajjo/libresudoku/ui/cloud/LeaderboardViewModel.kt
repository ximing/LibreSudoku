package com.kaajjo.libresudoku.ui.cloud

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.kaajjo.libresudoku.core.cloud.CloudSyncRepository
import com.kaajjo.libresudoku.core.cloud.LeaderboardResponseDto
import com.kaajjo.libresudoku.core.qqwing.GameDifficulty
import com.kaajjo.libresudoku.core.qqwing.GameType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import java.time.LocalDate
import javax.inject.Inject

data class LeaderboardUiState(
    val tab: Int = 0,
    val difficulty: GameDifficulty = GameDifficulty.Easy,
    val type: GameType = GameType.Default9x9,
    val date: LocalDate = LocalDate.now(),
    val loading: Boolean = true,
    val response: LeaderboardResponseDto? = null,
    val error: String? = null
)

@HiltViewModel
class LeaderboardViewModel @Inject constructor(private val repository: CloudSyncRepository) : ViewModel() {
    val session = repository.sessionState
    private val mutableState = MutableStateFlow(LeaderboardUiState())
    val state = mutableState.asStateFlow()
    val difficulties = listOf(GameDifficulty.Easy, GameDifficulty.Moderate, GameDifficulty.Hard, GameDifficulty.Challenge)
    val types = listOf(GameType.Default9x9, GameType.Default6x6, GameType.Default12x12,
        GameType.Killer9x9, GameType.Killer6x6, GameType.Killer12x12)
    private var initialized = false
    private var request: Job? = null
    private var requestId = 0

    init {
        viewModelScope.launch {
            session.map { it.user?.id to it.serverBaseUrl }.distinctUntilChanged().collect {
                if (initialized) refresh()
            }
        }
    }
    fun initialize(tab: Int) {
        if (initialized) return
        initialized = true
        mutableState.value = mutableState.value.copy(tab = tab.coerceIn(0, 2))
        refresh()
    }
    fun selectTab(tab: Int) {
        if (tab !in 0..2 || tab == state.value.tab) return
        mutableState.value = state.value.copy(tab = tab)
        refresh()
    }
    fun selectDifficulty(value: GameDifficulty) {
        if (value !in difficulties || value == state.value.difficulty) return
        mutableState.value = state.value.copy(difficulty = value)
        refresh()
    }
    fun selectType(value: GameType) {
        if (value !in types || value == state.value.type) return
        mutableState.value = state.value.copy(type = value)
        refresh()
    }
    fun refresh() {
        if (!initialized) return
        request?.cancel()
        val id = ++requestId
        val query = state.value.copy(date = LocalDate.now(), loading = true, response = null, error = null)
        mutableState.value = query
        request = viewModelScope.launch {
            val result = when (query.tab) {
                1 -> repository.fetchClassicLeaderboard(query.type, query.difficulty)
                2 -> repository.fetchStreakLeaderboard()
                else -> repository.fetchDailyLeaderboard(query.date.toString())
            }
            if (id != requestId) return@launch
            mutableState.value = query.copy(loading = false, response = result.getOrNull(),
                error = if (result.isFailure) result.exceptionOrNull()?.message.orEmpty() else null)
        }
    }
}
