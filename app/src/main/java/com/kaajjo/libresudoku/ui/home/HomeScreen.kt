package com.kaajjo.libresudoku.ui.home

import android.text.format.DateUtils
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.outlined.Folder
import androidx.compose.material.icons.rounded.EmojiEvents
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.Leaderboard
import androidx.compose.material.icons.rounded.PersonOutline
import androidx.compose.material.icons.rounded.MoreHoriz
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Replay
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import com.kaajjo.libresudoku.R
import com.kaajjo.libresudoku.core.cloud.CloudSessionState
import com.kaajjo.libresudoku.core.qqwing.GameDifficulty
import com.kaajjo.libresudoku.core.qqwing.GameType
import com.kaajjo.libresudoku.core.utils.toFormattedString
import com.kaajjo.libresudoku.data.database.model.SavedGame
import com.kaajjo.libresudoku.destinations.FoldersScreenDestination
import com.kaajjo.libresudoku.destinations.AccountScreenDestination
import com.kaajjo.libresudoku.destinations.LeaderboardScreenDestination
import com.kaajjo.libresudoku.destinations.GameScreenDestination
import com.kaajjo.libresudoku.destinations.GamesHistoryScreenDestination
import com.kaajjo.libresudoku.destinations.LearnScreenDestination
import com.kaajjo.libresudoku.destinations.MoreScreenDestination
import com.kaajjo.libresudoku.destinations.SettingsCategoriesScreenDestination
import com.kaajjo.libresudoku.destinations.StatisticsScreenDestination
import com.kaajjo.libresudoku.ui.components.AnimatedNavigation
import com.kaajjo.libresudoku.ui.components.DifficultyStars
import com.kaajjo.libresudoku.ui.components.GameBackdrop
import com.kaajjo.libresudoku.ui.components.GameIconPillButton
import com.kaajjo.libresudoku.ui.components.GameProgressBar
import com.kaajjo.libresudoku.ui.components.SculptedGameEmblem
import com.kaajjo.libresudoku.ui.components.ScrollbarLazyColumn
import com.kaajjo.libresudoku.ui.components.TactileGameButton
import com.kaajjo.libresudoku.ui.components.TactileSurfaceCard
import com.kaajjo.libresudoku.ui.components.board.BoardPreview
import com.kaajjo.libresudoku.ui.components.calculateBoardCompletion
import com.kaajjo.libresudoku.ui.components.generation.GenerationDialog
import com.kaajjo.libresudoku.ui.components.generation.GenerationState
import com.kaajjo.libresudoku.ui.cloud.CloudPlayerAvatar
import com.kaajjo.libresudoku.ui.theme.tabularNumbers
import com.ramcosta.composedestinations.annotation.Destination
import com.ramcosta.composedestinations.annotation.RootNavGraph
import com.ramcosta.composedestinations.navigation.DestinationsNavigator
import kotlin.math.roundToInt
import kotlin.math.sqrt
import kotlin.time.toKotlinDuration
import java.text.NumberFormat
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

@OptIn(ExperimentalMaterial3Api::class)
@Destination(style = AnimatedNavigation::class)
@RootNavGraph(start = true)
@Composable
fun HomeScreen(viewModel: HomeViewModel = hiltViewModel(), navigator: DestinationsNavigator) {
    var continueGameDialog by rememberSaveable { mutableStateOf(false) }
    var lastGamesBottomSheet by rememberSaveable { mutableStateOf(false) }
    var modePicker by rememberSaveable { mutableStateOf(false) }
    val lastGame by viewModel.lastSavedGame.collectAsStateWithLifecycle()
    val lastGames by viewModel.lastGames.collectAsStateWithLifecycle()
    val playerSummary by viewModel.playerSummary.collectAsStateWithLifecycle()
    val cloudSession by viewModel.cloudSession.collectAsStateWithLifecycle()
    val daily by viewModel.dailyChallenge.collectAsStateWithLifecycle()
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { viewModel.refreshDailyChallengeDate() }
    val saveSelection by viewModel.saveSelectedGameDifficultyType.collectAsStateWithLifecycle(false)
    val savedSelection by viewModel.lastSelectedGameDifficultyType.collectAsStateWithLifecycle(
        Pair(GameDifficulty.Easy, GameType.Default9x9)
    )
    LaunchedEffect(saveSelection) {
        if (saveSelection) {
            viewModel.selectedDifficulty = savedSelection.first
            viewModel.selectedType = savedSelection.second
        }
    }
    val generationState by viewModel.generation.state.collectAsStateWithLifecycle()
    LaunchedEffect(generationState) {
        if (generationState == GenerationState.Completed) {
            viewModel.generation.cancel()
            navigator.navigate(GameScreenDestination(viewModel.insertedBoardUid, playedBefore = false))
        }
    }
    GenerationDialog(generationState, viewModel.generation::retry, viewModel.generation::cancel)
    val dailyGenerationState by viewModel.dailyGeneration.state.collectAsStateWithLifecycle()
    GenerationDialog(dailyGenerationState, viewModel.dailyGeneration::retry, viewModel.dailyGeneration::cancel)
    val dailyNavigation by viewModel.dailyNavigationTarget.collectAsStateWithLifecycle()
    LaunchedEffect(dailyNavigation) {
        dailyNavigation?.let { target ->
            viewModel.consumeDailyNavigationTarget()
            navigator.navigate(GameScreenDestination(target.boardUid, playedBefore = target.playedBefore))
        }
    }

    val activeGame = lastGame?.takeUnless { it.completed }
    val activeBoard = lastGames.entries.firstOrNull { it.key.uid == activeGame?.uid }?.value
    val startNewGame: () -> Unit = {
        modePicker = false
        if (activeGame != null) continueGameDialog = true else viewModel.startGame()
    }

    GameBackdrop(showGridWatermark = true) {
        BoxWithConstraints(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding(), contentAlignment = Alignment.TopCenter) {
            val viewportHeight = maxHeight
            val compactHeader = viewportHeight < 780.dp
            Column(
                modifier = Modifier.widthIn(max = 520.dp).fillMaxWidth().verticalScroll(rememberScrollState())
                    .heightIn(min = viewportHeight).padding(horizontal = 20.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.SpaceBetween,
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                LobbyHud(navigator, playerSummary, cloudSession)
                Column(
                    modifier = Modifier.fillMaxWidth().padding(vertical = 12.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    LobbyBrand(compactHeader)
                    DailyChallengeCard(daily) {
                        if (daily.status == DailyChallengeStatus.Completed) navigator.navigate(LeaderboardScreenDestination(initialTab = 0))
                        else viewModel.startOrResumeDailyChallenge()
                    }
                    LobbyShowcase(
                        game = activeGame,
                        difficulty = if (activeGame != null) activeBoard?.difficulty ?: GameDifficulty.Unspecified
                            else viewModel.selectedDifficulty,
                        type = if (activeGame != null) activeBoard?.type ?: GameType.Unspecified
                            else viewModel.selectedType,
                        recentCount = lastGames.size,
                        onRecentGames = { lastGamesBottomSheet = true }
                    )
                }
                LobbyConsole(
                    difficulty = viewModel.selectedDifficulty,
                    type = viewModel.selectedType,
                    activeGame = activeGame,
                    onPickMode = { modePicker = true },
                    onPlay = startNewGame,
                    onContinue = {
                        activeGame?.let { navigator.navigate(GameScreenDestination(it.uid, playedBefore = true)) }
                    },
                    navigator = navigator
                )
            }
        }
    }

    if (modePicker) {
        ModalBottomSheet(
            onDismissRequest = { modePicker = false },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        ) {
            ModePicker(viewModel, startNewGame)
        }
    }
    if (continueGameDialog) {
        AlertDialog(
            title = { Text(stringResource(R.string.dialog_new_game_title)) },
            text = { Text(stringResource(R.string.dialog_new_game_text)) },
            confirmButton = {
                TextButton(onClick = {
                    continueGameDialog = false
                    viewModel.startGame()
                }) { Text(stringResource(R.string.dialog_new_game_positive)) }
            },
            dismissButton = {
                TextButton(onClick = { continueGameDialog = false }) { Text(stringResource(R.string.action_cancel)) }
            },
            onDismissRequest = { continueGameDialog = false }
        )
    }
    if (lastGamesBottomSheet) {
        ModalBottomSheet(
            onDismissRequest = { lastGamesBottomSheet = false },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        ) {
            Text(
                pluralStringResource(R.plurals.last_x_games, lastGames.size, lastGames.size),
                modifier = Modifier.padding(horizontal = 20.dp, vertical = 12.dp),
                style = MaterialTheme.typography.titleLarge
            )
            ScrollbarLazyColumn(
                contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 8.dp, bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                items(lastGames.toList(), key = { it.first.uid }) { (game, board) ->
                    SavedSudokuPreview(game.currentBoard, board.difficulty, board.type, game) {
                        lastGamesBottomSheet = false
                        navigator.navigate(GameScreenDestination(game.uid, playedBefore = true))
                    }
                }
            }
        }
    }
}

@Composable
private fun LobbyBrand(compact: Boolean) {
    val title: @Composable () -> Unit = {
        Text(
            stringResource(R.string.app_name),
            style = if (compact) MaterialTheme.typography.headlineMedium else MaterialTheme.typography.headlineLarge,
            fontWeight = FontWeight.Bold,
            color = MaterialTheme.colorScheme.onSurface
        )
    }
    if (compact) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            SculptedGameEmblem(size = 48.dp)
            title()
        }
    } else {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
            SculptedGameEmblem(size = 56.dp)
            title()
        }
    }
}

@Composable
private fun DailyChallengeCard(daily: DailyChallengeUiState, onClick: () -> Unit) {
    val colors = MaterialTheme.colorScheme
    val locale = LocalConfiguration.current.locales[0]
    val percent = remember(locale) { NumberFormat.getPercentInstance(locale) }
    val status = when (daily.status) {
        DailyChallengeStatus.NotStarted -> stringResource(R.string.daily_challenge_play)
        DailyChallengeStatus.InProgress -> "${stringResource(R.string.daily_challenge_continue)} · ${percent.format(daily.progress)}"
        DailyChallengeStatus.GaveUp -> stringResource(R.string.daily_challenge_retry)
        DailyChallengeStatus.Completed -> stringResource(R.string.daily_challenge_completed)
    }
    TactileSurfaceCard(
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp))
            .clickable(role = Role.Button, onClick = onClick),
        shape = RoundedCornerShape(20.dp),
        borderColor = colors.primary.copy(alpha = 0.3f),
        elevation = 2.dp
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            DailyCalendar(daily)
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        stringResource(R.string.daily_challenge_title),
                        modifier = Modifier.weight(1f, fill = false),
                        style = MaterialTheme.typography.titleMedium,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    if (daily.dailyStreak > 0) {
                        val streakDescription = stringResource(R.string.daily_challenge_streak, daily.dailyStreak)
                        Text(
                            "🔥 ${NumberFormat.getIntegerInstance(locale).format(daily.dailyStreak)}",
                            modifier = Modifier.clearAndSetSemantics { contentDescription = streakDescription },
                            style = MaterialTheme.typography.labelSmall.tabularNumbers(),
                            color = colors.primary
                        )
                    }
                }
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    DifficultyStars(daily.difficulty, starSize = 11.dp)
                    Text(
                        status,
                        style = MaterialTheme.typography.bodySmall.tabularNumbers(),
                        color = colors.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    if (daily.status == DailyChallengeStatus.Completed) {
                        Icon(Icons.Rounded.Leaderboard, stringResource(R.string.leaderboard_title), Modifier.size(14.dp), tint = colors.primary)
                    }
                }
            }
            val completed = daily.status == DailyChallengeStatus.Completed
            val gaveUp = daily.status == DailyChallengeStatus.GaveUp
            Surface(
                modifier = Modifier.size(36.dp),
                shape = CircleShape,
                color = if (completed) colors.primary else colors.primaryContainer,
                contentColor = if (completed) colors.onPrimary else colors.onPrimaryContainer
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        when {
                            completed -> Icons.Rounded.CheckCircle
                            gaveUp -> Icons.Rounded.Replay
                            else -> Icons.Rounded.PlayArrow
                        },
                        null,
                        Modifier.size(22.dp)
                    )
                }
            }
        }
    }
}

@Composable
private fun DailyCalendar(daily: DailyChallengeUiState) {
    val locale = LocalConfiguration.current.locales[0]
    val month = remember(daily.date, locale) { daily.date.format(DateTimeFormatter.ofPattern("MMM", locale)) }
    val day = remember(daily.date, locale) { NumberFormat.getIntegerInstance(locale).format(daily.date.dayOfMonth) }
    val description = remember(daily.date, locale) {
        daily.date.format(DateTimeFormatter.ofLocalizedDate(FormatStyle.FULL).withLocale(locale))
    }
    val colors = MaterialTheme.colorScheme
    Surface(
        modifier = Modifier.size(48.dp).clearAndSetSemantics { contentDescription = description },
        shape = RoundedCornerShape(14.dp),
        color = colors.surfaceContainerLowest,
        border = BorderStroke(1.dp, colors.primary.copy(alpha = 0.3f))
    ) {
        Column {
            Box(Modifier.fillMaxWidth().height(16.dp).background(colors.primaryContainer), contentAlignment = Alignment.Center) {
                Text(month, style = MaterialTheme.typography.labelSmall.copy(fontSize = 9.sp, lineHeight = 12.sp), color = colors.onPrimaryContainer)
            }
            Box(Modifier.fillMaxWidth().weight(1f), contentAlignment = Alignment.Center) {
                Text(day, style = MaterialTheme.typography.titleLarge.tabularNumbers(), fontWeight = FontWeight.Bold, color = colors.onSurface)
            }
        }
    }
}

@Composable
private fun LobbyHud(navigator: DestinationsNavigator, summary: HomePlayerSummary, cloud: CloudSessionState) {
    val locale = LocalConfiguration.current.locales[0]
    val numbers = remember(locale) { NumberFormat.getIntegerInstance(locale) }
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        GameIconPillButton(onClick = { navigator.navigate(StatisticsScreenDestination()) }, modifier = Modifier.weight(1f)) {
            Icon(
                Icons.Rounded.EmojiEvents,
                contentDescription = if (summary.completedGamesCount > 0) stringResource(R.string.nav_bar_statistics) else null,
                modifier = Modifier.size(20.dp)
            )
            Text(
                text = when {
                    summary.currentWinStreak > 0 -> "${numbers.format(summary.completedGamesCount)} · 🔥 ${numbers.format(summary.currentWinStreak)}"
                    summary.completedGamesCount > 0 -> numbers.format(summary.completedGamesCount)
                    else -> stringResource(R.string.nav_bar_statistics)
                },
                style = MaterialTheme.typography.labelLarge.tabularNumbers(),
                modifier = Modifier.weight(1f, fill = false),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
        LobbyHudMedallion(onClick = { navigator.navigate(LeaderboardScreenDestination(initialTab = 0)) }) {
            Icon(Icons.Rounded.Leaderboard, stringResource(R.string.leaderboard_title), Modifier.size(20.dp))
        }
        LobbyHudMedallion(onClick = { navigator.navigate(GamesHistoryScreenDestination()) }) {
            Icon(painterResource(R.drawable.ic_round_history_24), stringResource(R.string.history_title), Modifier.size(20.dp))
        }
        LobbyHudMedallion(onClick = { navigator.navigate(SettingsCategoriesScreenDestination()) }) {
            Icon(painterResource(R.drawable.ic_settings_24), stringResource(R.string.settings_title), Modifier.size(20.dp))
        }
        LobbyHudMedallion(onClick = { navigator.navigate(AccountScreenDestination()) }) {
            val user = cloud.user
            if (user == null) {
                Icon(Icons.Rounded.PersonOutline, stringResource(R.string.cloud_account_title), Modifier.size(20.dp))
            } else {
                val accountDescription = stringResource(R.string.cloud_account_title)
                Box(Modifier.fillMaxSize().padding(3.dp).semantics { contentDescription = accountDescription }, contentAlignment = Alignment.Center) {
                    CloudPlayerAvatar(user.displayName, user.avatarSeed, size = 38.dp)
                    if (cloud.isSyncing) CircularProgressIndicator(Modifier.fillMaxSize(), strokeWidth = 2.dp)
                    else Box(Modifier.align(Alignment.BottomEnd).offset(x = (-3).dp, y = (-3).dp).size(9.dp).clip(CircleShape)
                        .background(MaterialTheme.colorScheme.primary).border(2.dp, MaterialTheme.colorScheme.surface, CircleShape))
                }
            }
        }
    }
}

@Composable
private fun LobbyHudMedallion(onClick: () -> Unit, content: @Composable () -> Unit) {
    Surface(
        onClick = onClick, modifier = Modifier.size(44.dp), shape = CircleShape,
        color = MaterialTheme.colorScheme.surfaceContainerHigh,
        contentColor = MaterialTheme.colorScheme.onSurface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.45f)),
        shadowElevation = 2.dp
    ) { Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { content() } }
}

@Composable
private fun LobbyShowcase(
    game: SavedGame?,
    difficulty: GameDifficulty,
    type: GameType,
    recentCount: Int,
    onRecentGames: () -> Unit
) {
    val artwork = remember(type, difficulty) { lobbyBoardArtwork(type, difficulty) }
    TactileSurfaceCard(
        modifier = Modifier.fillMaxWidth(),
        borderColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.25f),
        elevation = 5.dp
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            BoardTray(game?.currentBoard ?: artwork)
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(stringResource(difficulty.resName), style = MaterialTheme.typography.titleLarge)
                DifficultyStars(difficulty, starSize = 14.dp)
                ModeBadge(type)
                if (game != null) {
                    GameProgressBar(calculateBoardCompletion(game.currentBoard))
                    CompletionLabel(game.currentBoard)
                    ElapsedTime(game)
                }
            }
        }
        if (game != null) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                RelativeLastPlayed(game, Modifier.weight(1f))
                if (recentCount > 1) {
                    Surface(onClick = onRecentGames, shape = CircleShape, color = MaterialTheme.colorScheme.secondaryContainer) {
                        Row(
                            Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                pluralStringResource(R.plurals.last_x_games, recentCount, recentCount),
                                style = MaterialTheme.typography.labelSmall
                            )
                            Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, null, Modifier.size(16.dp))
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun LobbyConsole(
    difficulty: GameDifficulty,
    type: GameType,
    activeGame: SavedGame?,
    onPickMode: () -> Unit,
    onPlay: () -> Unit,
    onContinue: () -> Unit,
    navigator: DestinationsNavigator
) {
    val selectionLabel = "${stringResource(difficulty.resName)} · ${stringResource(type.resName)}"
    Column(modifier = Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        TactileSurfaceCard(
            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp))
                .clickable(role = Role.Button, onClick = onPickMode),
            shape = RoundedCornerShape(18.dp),
            elevation = 2.dp
        ) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                DifficultyStars(difficulty)
                Text(
                    selectionLabel,
                    style = MaterialTheme.typography.labelLarge,
                    modifier = Modifier.weight(1f)
                )
                Icon(Icons.Rounded.KeyboardArrowDown, null, Modifier.size(20.dp))
            }
        }
        TactileGameButton(
            onClick = if (activeGame == null) onPlay else onContinue,
            modifier = Modifier.fillMaxWidth().height(if (activeGame == null) 58.dp else 56.dp),
            contentPadding = PaddingValues(horizontal = 20.dp, vertical = 12.dp)
        ) {
            Icon(Icons.Rounded.PlayArrow, null, Modifier.size(24.dp))
            Text(
                stringResource(if (activeGame == null) R.string.action_play else R.string.action_continue),
                modifier = Modifier.padding(start = 8.dp),
                style = MaterialTheme.typography.titleMedium
            )
        }
        if (activeGame != null) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                TactileGameButton(
                    onClick = onPlay,
                    modifier = Modifier.weight(1f).height(50.dp),
                    containerColor = MaterialTheme.colorScheme.secondaryContainer,
                    contentColor = MaterialTheme.colorScheme.onSecondaryContainer,
                    lipHeight = 3.dp,
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 10.dp)
                ) {
                    Text(stringResource(R.string.action_play), fontWeight = FontWeight.SemiBold)
                    Text(
                        selectionLabel,
                        modifier = Modifier.padding(start = 8.dp),
                        style = MaterialTheme.typography.labelSmall,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                GameIconPillButton(Icons.Rounded.Tune, "${stringResource(R.string.filter_label)}: $selectionLabel", onPickMode)
            }
        }
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.Center,
            verticalAlignment = Alignment.CenterVertically
        ) {
            TextButton(onClick = { navigator.navigate(FoldersScreenDestination()) }, contentPadding = PaddingValues(8.dp)) {
                Icon(Icons.Outlined.Folder, null, Modifier.size(16.dp))
                Text(stringResource(R.string.title_folders), Modifier.padding(start = 4.dp), style = MaterialTheme.typography.labelMedium)
            }
            TextButton(onClick = { navigator.navigate(LearnScreenDestination()) }, contentPadding = PaddingValues(8.dp)) {
                Icon(painterResource(R.drawable.ic_outline_help_outline_24), null, Modifier.size(16.dp))
                Text(stringResource(R.string.learn_screen_title), Modifier.padding(start = 4.dp), style = MaterialTheme.typography.labelMedium)
            }
            TextButton(onClick = { navigator.navigate(MoreScreenDestination()) }, contentPadding = PaddingValues(8.dp)) {
                Icon(Icons.Rounded.MoreHoriz, null, Modifier.size(16.dp))
                Text(stringResource(R.string.nav_bar_more), Modifier.padding(start = 4.dp), style = MaterialTheme.typography.labelMedium)
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ModePicker(viewModel: HomeViewModel, onPlay: () -> Unit) {
    Column(
        modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(20.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            SculptedGameEmblem(size = 40.dp)
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(stringResource(viewModel.selectedDifficulty.resName), style = MaterialTheme.typography.headlineSmall)
                DifficultyStars(viewModel.selectedDifficulty)
            }
            ModeBadge(viewModel.selectedType)
        }
        FlowRow(
            modifier = Modifier.fillMaxWidth().selectableGroup(),
            maxItemsInEachRow = 2,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            viewModel.availableDifficulties.forEach { difficulty ->
                PickerTile(difficulty == viewModel.selectedDifficulty, { viewModel.selectDifficulty(difficulty) }, Modifier.weight(1f)) {
                    DifficultyStars(difficulty, starSize = 16.dp)
                    Text(stringResource(difficulty.resName), style = MaterialTheme.typography.titleSmall, textAlign = TextAlign.Center)
                }
            }
        }
        FlowRow(
            modifier = Modifier.fillMaxWidth().selectableGroup(),
            maxItemsInEachRow = 3,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            listOf(
                GameType.Default9x9, GameType.Default6x6, GameType.Default12x12,
                GameType.Killer9x9, GameType.Killer6x6, GameType.Killer12x12
            ).filter { it in viewModel.availableTypes }.forEach { type ->
                PickerTile(type == viewModel.selectedType, { viewModel.selectType(type) }, Modifier.weight(1f)) {
                    MiniModeGrid(type)
                    Text(stringResource(type.resName), style = MaterialTheme.typography.labelMedium, textAlign = TextAlign.Center)
                }
            }
        }
        TactileGameButton(onClick = onPlay, modifier = Modifier.fillMaxWidth().height(58.dp)) {
            Icon(Icons.Rounded.PlayArrow, null, Modifier.size(24.dp))
            Text(stringResource(R.string.action_play), Modifier.padding(start = 8.dp))
        }
    }
}

@Composable
private fun PickerTile(selected: Boolean, onClick: () -> Unit, modifier: Modifier, content: @Composable ColumnScope.() -> Unit) {
    val interactions = remember { MutableInteractionSource() }
    val pressed by interactions.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = if (pressed) 0.95f else if (selected) 1f else 0.97f,
        animationSpec = spring(dampingRatio = Spring.DampingRatioMediumBouncy),
        label = "Mode tile selection"
    )
    val container by animateColorAsState(
        if (selected) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainerLow,
        label = "Mode tile color"
    )
    val contentColor by animateColorAsState(
        if (selected) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurface,
        label = "Mode tile content"
    )
    TactileSurfaceCard(
        modifier = modifier.graphicsLayer { scaleX = scale; scaleY = scale }
            .clip(RoundedCornerShape(18.dp))
            .selectable(selected, interactions, null, role = Role.RadioButton, onClick = onClick),
        shape = RoundedCornerShape(18.dp),
        containerColor = container,
        borderColor = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.45f),
        elevation = if (selected) 3.dp else 1.dp
    ) {
        CompositionLocalProvider(LocalContentColor provides contentColor) {
            Column(
                modifier = Modifier.fillMaxWidth().heightIn(min = 76.dp).padding(10.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterVertically),
                content = content
            )
        }
    }
}

@Composable
private fun BoardTray(board: String, modifier: Modifier = Modifier) {
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(18.dp),
        color = MaterialTheme.colorScheme.surfaceContainerHighest,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f))
    ) {
        Box(Modifier.padding(6.dp)) {
            val size = sqrt(board.length.toFloat()).toInt().coerceAtLeast(1)
            BoardPreview(
                modifier = Modifier.size(120.dp),
                size = size,
                boardString = board,
                mainTextSize = when (size) { 6 -> 12.sp; 12 -> 6.sp; else -> 9.sp }
            )
        }
    }
}

@Composable
private fun ModeBadge(type: GameType) {
    Surface(shape = RoundedCornerShape(8.dp), color = MaterialTheme.colorScheme.surfaceContainerHighest) {
        Row(
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp)
        ) {
            MiniModeGrid(type, Modifier.size(14.dp))
            Text(stringResource(type.resName), style = MaterialTheme.typography.labelSmall)
        }
    }
}

@Composable
private fun MiniModeGrid(type: GameType, modifier: Modifier = Modifier.size(22.dp)) {
    val ink = MaterialTheme.colorScheme.primary
    val killer = type == GameType.Killer6x6 || type == GameType.Killer9x9 || type == GameType.Killer12x12
    Canvas(modifier) {
        val width = 1.dp.toPx()
        val inset = width / 2f
        drawRoundRect(ink, Offset(inset, inset), Size(size.width - width, size.height - width), CornerRadius(2.dp.toPx()), style = Stroke(width))
        for (index in 1..2) {
            val position = size.width * index / 3f
            drawLine(ink.copy(alpha = 0.5f), Offset(position, 0f), Offset(position, size.height), width)
            drawLine(ink.copy(alpha = 0.5f), Offset(0f, position), Offset(size.width, position), width)
        }
        if (killer) {
            val cageInset = size.width * 0.12f
            drawRoundRect(
                ink, Offset(cageInset, cageInset), Size(size.width * 0.45f, size.height * 0.76f),
                CornerRadius(1.dp.toPx()),
                style = Stroke(width, pathEffect = PathEffect.dashPathEffect(floatArrayOf(2.dp.toPx(), 1.dp.toPx())))
            )
        }
    }
}

/** Symmetric display clues over a valid Latin-pattern Sudoku, never saved or played. */
private fun lobbyBoardArtwork(type: GameType, difficulty: GameDifficulty): String {
    val size = type.size.coerceAtLeast(1)
    val threshold = when (difficulty) {
        GameDifficulty.Easy -> 6
        GameDifficulty.Moderate -> 5
        GameDifficulty.Hard -> 4
        else -> 3
    }
    return buildString(size * size) {
        repeat(size * size) { position ->
            val row = position / size
            val column = position % size
            val mirror = minOf(position, size * size - 1 - position)
            val value = (row % type.sectionHeight * type.sectionWidth + row / type.sectionHeight + column) % size
            append(if ((mirror * 7 + 3) % 11 < threshold) "123456789ABC"[value] else '0')
        }
    }
}

@Composable
private fun CompletionLabel(board: String) {
    Text(
        stringResource(R.string.saved_game_progress_percentage, (calculateBoardCompletion(board) * 100).roundToInt()),
        style = MaterialTheme.typography.labelMedium.tabularNumbers(),
        color = MaterialTheme.colorScheme.onSurfaceVariant
    )
}

@Composable
private fun ElapsedTime(game: SavedGame) {
    Text(game.timer.toKotlinDuration().toFormattedString(), style = MaterialTheme.typography.titleSmall.tabularNumbers())
}

@Composable
private fun RelativeLastPlayed(game: SavedGame, modifier: Modifier = Modifier) {
    game.lastPlayed?.let { lastPlayed ->
        val relative = remember(lastPlayed) {
            DateUtils.getRelativeTimeSpanString(lastPlayed.toInstant().toEpochMilli(), System.currentTimeMillis(), DateUtils.MINUTE_IN_MILLIS).toString()
        }
        Text(relative, modifier, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
fun SavedSudokuPreview(
    board: String,
    difficulty: GameDifficulty,
    type: GameType,
    savedGame: SavedGame,
    modifier: Modifier = Modifier,
    onClick: () -> Unit = {}
) {
    TactileSurfaceCard(
        modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).clickable(role = Role.Button, onClick = onClick),
        shape = RoundedCornerShape(20.dp)
    ) {
        Row(
            modifier = Modifier.padding(12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            BoardTray(board)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(stringResource(difficulty.resName), style = MaterialTheme.typography.titleMedium)
                DifficultyStars(difficulty)
                Text(stringResource(type.resName), style = MaterialTheme.typography.labelMedium)
                GameProgressBar(calculateBoardCompletion(board))
                CompletionLabel(board)
                ElapsedTime(savedGame)
                RelativeLastPlayed(savedGame)
            }
            Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}
