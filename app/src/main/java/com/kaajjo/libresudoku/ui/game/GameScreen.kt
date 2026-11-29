package com.kaajjo.libresudoku.ui.game

import android.os.Build
import android.os.Build.VERSION.SDK_INT
import android.view.HapticFeedbackConstants
import android.view.View
import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.keyframes
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.FavoriteBorder
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CenterAlignedTopAppBar
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.rememberVectorPainter
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.flowWithLifecycle
import com.kaajjo.libresudoku.R
import com.kaajjo.libresudoku.core.Cell
import com.kaajjo.libresudoku.core.PreferencesConstants
import com.kaajjo.libresudoku.core.audio.GameSoundManager
import com.kaajjo.libresudoku.core.qqwing.GameType
import com.kaajjo.libresudoku.core.qqwing.advanced_hint.AdvancedHintData
import com.kaajjo.libresudoku.core.utils.SudokuUtils
import com.kaajjo.libresudoku.destinations.SettingsAdvancedHintScreenDestination
import com.kaajjo.libresudoku.destinations.SettingsCategoriesScreenDestination
import com.kaajjo.libresudoku.ui.components.AdvancedHintContainer
import com.kaajjo.libresudoku.ui.components.AnimatedNavigation
import com.kaajjo.libresudoku.ui.components.DifficultyStars
import com.kaajjo.libresudoku.ui.components.GameBackdrop
import com.kaajjo.libresudoku.ui.components.GameProgressBar
import com.kaajjo.libresudoku.ui.components.TactileGameButton
import com.kaajjo.libresudoku.ui.components.board.Board
import com.kaajjo.libresudoku.ui.components.calculateBoardCompletion
import com.kaajjo.libresudoku.ui.game.components.DefaultGameKeyboard
import com.kaajjo.libresudoku.ui.game.components.GameMenu
import com.kaajjo.libresudoku.ui.game.components.NotesMenu
import com.kaajjo.libresudoku.ui.game.components.ToolBarItem
import com.kaajjo.libresudoku.ui.game.components.ToolbarItem
import com.kaajjo.libresudoku.ui.game.components.UndoRedoMenu
import com.kaajjo.libresudoku.ui.game.models.GameUiEvent
import com.kaajjo.libresudoku.ui.game.models.GameUiSideEffect
import com.kaajjo.libresudoku.ui.game.models.GameUiState
import com.kaajjo.libresudoku.ui.onboarding.FirstGameDialog
import com.kaajjo.libresudoku.ui.theme.tabularNumbers
import com.kaajjo.libresudoku.ui.util.ReverseArrangement
import com.ramcosta.composedestinations.annotation.Destination
import com.ramcosta.composedestinations.navigation.DestinationsNavigator
import dagger.hilt.EntryPoint
import dagger.hilt.InstallIn
import dagger.hilt.android.EntryPointAccessors
import dagger.hilt.components.SingletonComponent
import kotlin.math.abs
import kotlin.math.sin
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

@EntryPoint
@InstallIn(SingletonComponent::class)
interface GameSoundEntryPoint {
    fun soundManager(): GameSoundManager
}

private class GameFeedbackState {
    var popCell by mutableStateOf<Pair<Int, Int>?>(null)
    val popScale = Animatable(1f)
    var shakeCell by mutableStateOf<Pair<Int, Int>?>(null)
    var lostHeartIndex by mutableStateOf<Int?>(null)
    val shakeProgress = Animatable(1f)
    var wave by mutableStateOf<GameUiSideEffect.UnitsCompletedWave?>(null)
    val waveProgress = Animatable(1f)
}

@Destination(
    style = AnimatedNavigation::class,
    navArgsDelegate = GameScreenNavArgs::class
)
@Composable
fun GameScreen(
    viewModel: GameViewModel = hiltViewModel(),
    navigator: DestinationsNavigator
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val lifecycleOwner = LocalLifecycleOwner.current
    val localView = LocalView.current
    val clipboardManager = LocalClipboardManager.current
    val context = LocalContext.current
    var restartButtonAngle by remember { mutableFloatStateOf(0f) }
    val feedback = remember { GameFeedbackState() }
    val soundManager = remember(context.applicationContext) {
        EntryPointAccessors.fromApplication(context.applicationContext, GameSoundEntryPoint::class.java).soundManager()
    }

    LaunchedEffect(viewModel, lifecycleOwner, navigator, clipboardManager, context, localView) {
        var popJob: Job? = null
        var shakeJob: Job? = null
        var waveJob: Job? = null
        viewModel.effect
            .flowWithLifecycle(lifecycleOwner.lifecycle, Lifecycle.State.STARTED)
            .collect { effect ->
                when (effect) {
                    is GameUiSideEffect.PlaySound -> soundManager.play(effect.effect)
                    is GameUiSideEffect.CellPlacedPop -> {
                        popJob?.cancel()
                        popJob = launch {
                            feedback.popCell = effect.row to effect.col
                            feedback.popScale.snapTo(0.72f)
                            feedback.popScale.animateTo(1f, keyframes {
                                durationMillis = 160
                                0.72f at 0 using FastOutSlowInEasing
                                1.12f at 80 using FastOutSlowInEasing
                                1f at 160
                            })
                            feedback.popCell = null
                        }
                    }
                    is GameUiSideEffect.CellMistakeShake -> {
                        shakeJob?.cancel()
                        shakeJob = launch {
                            feedback.shakeCell = effect.row to effect.col
                            feedback.lostHeartIndex = effect.lostHeartIndex
                            feedback.shakeProgress.snapTo(0f)
                            feedback.shakeProgress.animateTo(1f, tween(240, easing = LinearEasing))
                            feedback.shakeCell = null
                            feedback.lostHeartIndex = null
                        }
                    }
                    is GameUiSideEffect.UnitsCompletedWave -> {
                        waveJob?.cancel()
                        waveJob = launch {
                            feedback.wave = effect
                            feedback.waveProgress.snapTo(0f)
                            feedback.waveProgress.animateTo(1f, tween(520, easing = LinearEasing))
                            feedback.wave = null
                        }
                    }
                    GameUiSideEffect.CelebrationHaptic -> localView.performHapticFeedback(
                        if (SDK_INT >= Build.VERSION_CODES.R) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.VIRTUAL_KEY
                    )
                    GameUiSideEffect.ErrorHaptic -> localView.performHapticFeedback(
                        if (SDK_INT >= Build.VERSION_CODES.R) HapticFeedbackConstants.REJECT else HapticFeedbackConstants.LONG_PRESS
                    )
                    GameUiSideEffect.NavigateBack -> navigator.popBackStack()
                    GameUiSideEffect.OpenSettings -> navigator.navigate(
                        SettingsCategoriesScreenDestination(launchedFromGame = true)
                    )
                    GameUiSideEffect.OpenHintSettings -> navigator.navigate(
                        SettingsAdvancedHintScreenDestination
                    )
                    is GameUiSideEffect.CopyBoard -> {
                        clipboardManager.setText(AnnotatedString(effect.board))
                        if (SDK_INT < 33) {
                            Toast.makeText(
                                context,
                                R.string.export_string_state_copied,
                                Toast.LENGTH_SHORT
                            ).show()
                        }
                    }
                    GameUiSideEffect.HapticFeedback -> {
                        localView.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY)
                    }
                    GameUiSideEffect.GameRestarted -> {
                        popJob?.cancel()
                        shakeJob?.cancel()
                        waveJob?.cancel()
                        feedback.popCell = null
                        feedback.shakeCell = null
                        feedback.lostHeartIndex = null
                        feedback.wave = null
                        restartButtonAngle -= 360f
                    }
                    GameUiSideEffect.SaveFailed -> Toast.makeText(
                        context,
                        R.string.game_save_error,
                        Toast.LENGTH_LONG
                    ).show()
                }
            }
    }

    OnLifecycleEvent { _, event ->
        when (event) {
            Lifecycle.Event.ON_RESUME -> viewModel.sendEvent(GameUiEvent.ScreenResumed)
            Lifecycle.Event.ON_PAUSE, Lifecycle.Event.ON_DESTROY -> {
                viewModel.sendEvent(GameUiEvent.ScreenPaused)
            }
            else -> Unit
        }
    }
    DisposableEffect(viewModel) {
        onDispose { viewModel.sendEvent(GameUiEvent.ScreenPaused) }
    }

    if (uiState.settings.keepScreenOn) {
        KeepScreenOn()
    }

    BackHandler { viewModel.sendEvent(GameUiEvent.NavigateBack) }

    GameScreenContent(
        uiState = uiState,
        onEvent = viewModel::sendEvent,
        restartButtonAngle = restartButtonAngle,
        feedback = feedback
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun GameScreenContent(
    uiState: GameUiState,
    onEvent: (GameUiEvent) -> Unit,
    restartButtonAngle: Float,
    feedback: GameFeedbackState
) {
    val settings = uiState.settings
    val sudokuUtils = remember { SudokuUtils() }
    val fontSize = remember(settings.fontSize, uiState.gameType) {
        sudokuUtils.getFontSize(uiState.gameType, settings.fontSize)
    }
    val restartButtonAnimation by animateFloatAsState(
        targetValue = restartButtonAngle,
        animationSpec = tween(durationMillis = 250),
        label = "restartButtonAnimation"
    )
    val boardBlur by animateDpAsState(
        targetValue = if (uiState.gamePlaying || uiState.endGame) 0.dp else 10.dp,
        label = "Game board blur"
    )
    val boardScale by animateFloatAsState(
        targetValue = if (uiState.gamePlaying || uiState.endGame) 1f else 0.90f,
        label = "Game board scale"
    )

    BackHandler(enabled = uiState.advancedHintMode) {
        onEvent(GameUiEvent.CancelAdvancedHint)
    }

    GameBackdrop(showGridWatermark = false) {
        Scaffold(
            containerColor = Color.Transparent,
            topBar = {
                CenterAlignedTopAppBar(
                    colors = TopAppBarDefaults.centerAlignedTopAppBarColors(
                        containerColor = Color.Transparent,
                        scrolledContainerColor = Color.Transparent
                    ),
                    title = {
                        Text(
                            stringResource(uiState.gameType.resName),
                            style = MaterialTheme.typography.titleSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    },
                    navigationIcon = {
                        IconButton(onClick = { onEvent(GameUiEvent.NavigateBack) }) {
                            Icon(
                                painter = painterResource(R.drawable.ic_round_arrow_back_24),
                                contentDescription = stringResource(R.string.nav_back)
                            )
                        }
                    },
                    actions = {
                        if (!uiState.isLoading && !uiState.loadError) {
                            AnimatedVisibility(
                                visible = uiState.endGame &&
                                        (uiState.mistakesCount >= PreferencesConstants.MISTAKES_LIMIT || uiState.giveUp)
                            ) {
                                FilledTonalButton(onClick = { onEvent(GameUiEvent.ToggleSolution) }) {
                                    AnimatedContent(
                                        targetState = uiState.showSolution,
                                        label = "Show solution/mine button"
                                    ) { showSolution ->
                                        Text(
                                            stringResource(
                                                if (showSolution) R.string.action_show_mine_sudoku
                                                else R.string.action_show_solution
                                            )
                                        )
                                    }
                                }
                            }
                            AnimatedVisibility(visible = !uiState.endGame) {
                                val rotationAngle by animateFloatAsState(
                                    targetValue = if (uiState.gamePlaying) 0f else 360f,
                                    label = "Play/Pause game icon rotation"
                                )
                                IconButton(onClick = { onEvent(GameUiEvent.TogglePause) }, modifier = Modifier.size(40.dp)) {
                                    Icon(
                                        modifier = Modifier.rotate(rotationAngle),
                                        painter = painterResource(
                                            if (uiState.gamePlaying) R.drawable.ic_round_pause_24
                                            else R.drawable.ic_round_play_24
                                        ),
                                        contentDescription = if (uiState.gamePlaying) "Pause" else stringResource(R.string.action_continue)
                                    )
                                }
                            }
                            AnimatedVisibility(visible = !uiState.endGame || uiState.giveUp) {
                                IconButton(onClick = { onEvent(GameUiEvent.ShowRestartDialog) }, modifier = Modifier.size(40.dp)) {
                                    Icon(
                                        modifier = Modifier.rotate(restartButtonAnimation),
                                        painter = painterResource(R.drawable.ic_round_replay_24),
                                        contentDescription = stringResource(R.string.action_reset_game)
                                    )
                                }
                            }
                            AnimatedVisibility(visible = !uiState.endGame) {
                                Box {
                                    IconButton(onClick = {
                                        onEvent(GameUiEvent.SetMenuVisible(!uiState.showMenu))
                                    }, modifier = Modifier.size(40.dp)) {
                                        Icon(Icons.Default.MoreVert, contentDescription = stringResource(R.string.nav_bar_more))
                                    }
                                    GameMenu(
                                        expanded = uiState.showMenu,
                                        onDismiss = { onEvent(GameUiEvent.SetMenuVisible(false)) },
                                        onGiveUpClick = { onEvent(GameUiEvent.ShowGiveUpDialog) },
                                        onSettingsClick = { onEvent(GameUiEvent.OpenSettings) },
                                        onExportClick = { onEvent(GameUiEvent.ExportBoard) }
                                    )
                                }
                            }
                        }
                    }
                )
            }
        ) { scaffoldPaddings ->
            if (uiState.isLoading || uiState.loadError) {
                Box(
                    modifier = Modifier.fillMaxSize().padding(scaffoldPaddings),
                    contentAlignment = Alignment.Center
                ) {
                    if (uiState.isLoading) {
                        CircularProgressIndicator()
                    } else {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            Text(stringResource(R.string.game_load_error))
                            TextButton(onClick = { onEvent(GameUiEvent.RetryLoading) }) {
                                Text(stringResource(R.string.action_retry))
                            }
                        }
                    }
                }
                return@Scaffold
            }

            BoxWithConstraints(Modifier.fillMaxSize().padding(scaffoldPaddings)) {
                val availableHeight = maxHeight
                val landscape = maxWidth > maxHeight * 1.05f
                val compact = availableHeight < 660.dp || uiState.size == 12
                val showingPanel = uiState.endGame || uiState.advancedHintMode
                if (landscape) {
                    Row(
                        modifier = Modifier.fillMaxSize().padding(horizontal = 12.dp, vertical = 4.dp),
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        GameBoardStage(
                            uiState, onEvent, feedback, fontSize, boardBlur, boardScale,
                            modifier = Modifier.weight(1.1f).fillMaxHeight()
                        )
                        Box(
                            modifier = Modifier.weight(0.9f).fillMaxHeight(),
                            contentAlignment = Alignment.TopCenter
                        ) {
                            Column(
                                modifier = Modifier.widthIn(max = 420.dp).fillMaxSize(),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                GameStatusHud(uiState, feedback)
                                GameModeStatusSlot(uiState)
                                GameBottomPanel(
                                    uiState, onEvent, compact = compact,
                                    keyboardColumns = when {
                                        uiState.size == 12 -> if (availableHeight < 360.dp) 6 else 4
                                        uiState.size == 9 && availableHeight < 360.dp -> 5
                                        else -> 3
                                    },
                                    modifier = Modifier.fillMaxWidth().weight(1f, fill = false)
                                )
                            }
                        }
                    }
                } else {
                    Column(
                        modifier = Modifier.fillMaxSize().padding(horizontal = 12.dp, vertical = 4.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        GameStatusHud(uiState, feedback)
                        GameBoardStage(
                            uiState, onEvent, feedback, fontSize, boardBlur, boardScale,
                            modifier = Modifier.weight(1f).fillMaxWidth()
                        )
                        GameModeStatusSlot(uiState)
                        Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                            GameBottomPanel(
                                uiState, onEvent, compact = compact,
                                modifier = Modifier.widthIn(max = 520.dp).fillMaxWidth().then(
                                    if (showingPanel) Modifier.heightIn(max = availableHeight * 0.45f) else Modifier
                                )
                            )
                        }
                    }
                }
            }
        }
    }

    if (!uiState.isLoading && !uiState.loadError && settings.firstGame) {
        FirstGameDialog(onFinished = { onEvent(GameUiEvent.FirstGameFinished) })
    }
    if (uiState.restartDialog) {
        AlertDialog(
            title = { Text(stringResource(R.string.action_reset_game)) },
            text = { Text(stringResource(R.string.reset_game_text)) },
            dismissButton = {
                TextButton(onClick = { onEvent(GameUiEvent.DismissRestartDialog) }) {
                    Text(stringResource(R.string.dialog_no))
                }
            },
            confirmButton = {
                TextButton(onClick = { onEvent(GameUiEvent.ConfirmRestart) }) {
                    Text(stringResource(R.string.dialog_yes))
                }
            },
            onDismissRequest = { onEvent(GameUiEvent.DismissRestartDialog) }
        )
    } else if (uiState.giveUpDialog) {
        AlertDialog(
            title = { Text(stringResource(R.string.action_give_up)) },
            text = { Text(stringResource(R.string.give_up_text)) },
            dismissButton = {
                TextButton(onClick = { onEvent(GameUiEvent.DismissGiveUpDialog) }) {
                    Text(stringResource(R.string.dialog_no))
                }
            },
            confirmButton = {
                TextButton(onClick = { onEvent(GameUiEvent.ConfirmGiveUp) }) {
                    Text(stringResource(R.string.dialog_yes))
                }
            },
            onDismissRequest = { onEvent(GameUiEvent.DismissGiveUpDialog) }
        )
    }
}

@Composable
private fun GameStatusHud(uiState: GameUiState, feedback: GameFeedbackState) {
    val settings = uiState.settings
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Surface(
                modifier = Modifier.weight(1f, fill = false),
                shape = RoundedCornerShape(12.dp),
                color = MaterialTheme.colorScheme.surfaceContainerHigh
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    DifficultyStars(uiState.gameDifficulty, starSize = 11.dp)
                    Text(
                        stringResource(uiState.gameDifficulty.resName),
                        style = MaterialTheme.typography.labelMedium,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false)
                    )
                }
            }
            if (settings.mistakesLimit && settings.mistakesMethod != 0) {
                GameLifeHearts(uiState.mistakesCount, feedback.lostHeartIndex, feedback.shakeProgress.value)
            }
            if (settings.timerEnabled || uiState.endGame) {
                TopBoardSection(
                    text = uiState.timeText,
                    icon = Icons.Rounded.Schedule,
                    muted = !uiState.gamePlaying && !uiState.endGame
                )
            }
        }
        GameProgressBar(
            progress = calculateBoardCompletion(uiState.gameBoard),
            modifier = Modifier.padding(horizontal = 6.dp),
            height = 5.dp
        )
    }
}

@Composable
private fun GameBoardStage(
    uiState: GameUiState,
    onEvent: (GameUiEvent) -> Unit,
    feedback: GameFeedbackState,
    fontSize: TextUnit,
    boardBlur: Dp,
    boardScale: Float,
    modifier: Modifier = Modifier
) {
    val settings = uiState.settings
    BoxWithConstraints(modifier = modifier, contentAlignment = Alignment.Center) {
        val boardSide = minOf(maxWidth, maxHeight)
        Board(
            modifier = Modifier.size(boardSide).blur(boardBlur).scale(boardScale, boardScale),
            board = if (uiState.showSolution) uiState.solvedBoard else uiState.gameBoard,
            size = uiState.size,
            mainTextSize = fontSize,
            autoFontSize = settings.fontSize == 0,
            notes = uiState.notes,
            selectedCell = uiState.currCell,
            onClick = { cell ->
                onEvent(GameUiEvent.CellTapped(cell.row, cell.col))
            },
            onLongClick = { cell ->
                onEvent(GameUiEvent.CellTapped(cell.row, cell.col, longTap = true))
            },
            identicalNumbersHighlight = settings.identicalHighlight,
            errorsHighlight = settings.mistakesMethod != 0,
            positionLines = settings.positionLines,
            notesToHighlight = if (uiState.digitFirstNumber > 0) {
                uiState.notes.filter { it.value == uiState.digitFirstNumber }
            } else {
                emptyList()
            },
            enabled = uiState.gamePlaying && !uiState.endGame,
            questions = !(uiState.gamePlaying || uiState.endGame) && SDK_INT < Build.VERSION_CODES.R,
            renderNotes = uiState.renderNotes && !uiState.showSolution,
            zoomable = uiState.gameType == GameType.Default12x12 || uiState.gameType == GameType.Killer12x12,
            crossHighlight = settings.crossHighlight,
            cages = uiState.cages,
            popCell = feedback.popCell,
            popScale = feedback.popScale.value,
            shakeCell = feedback.shakeCell,
            shakeOffsetPx = dampedShake(feedback.shakeProgress.value) * with(LocalDensity.current) { 7.dp.toPx() },
            waveCells = feedback.wave?.let { wave ->
                val farthest = wave.cells.maxOfOrNull { (r, c) -> abs(r - wave.originRow) + abs(c - wave.originCol) } ?: 1
                wave.cells.associateWith { (r, c) ->
                    val distance = abs(r - wave.originRow) + abs(c - wave.originCol)
                    val delay = distance.toFloat() / farthest.coerceAtLeast(1) * 0.6f
                    val phase = ((feedback.waveProgress.value - delay) / 0.4f).coerceIn(0f, 1f)
                    sin(phase * Math.PI).toFloat().coerceAtLeast(0f)
                }
            } ?: emptyMap(),
            cellsToHighlight = uiState.advancedHintData
                ?.takeIf { uiState.advancedHintMode }
                ?.let { it.helpCells + it.targetCell }
        )
        androidx.compose.animation.AnimatedVisibility(
            visible = !uiState.gamePlaying && !uiState.endGame,
            modifier = Modifier.align(Alignment.Center),
            enter = fadeIn(),
            exit = fadeOut()
        ) {
            Surface(
                shape = CircleShape,
                color = MaterialTheme.colorScheme.primary.copy(alpha = 0.08f),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.22f))
            ) {
                TactileGameButton(
                    onClick = { onEvent(GameUiEvent.TogglePause) },
                    modifier = Modifier.padding(8.dp).size(68.dp),
                    shape = RoundedCornerShape(34.dp),
                    containerColor = MaterialTheme.colorScheme.primaryContainer,
                    contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                    lipHeight = 4.dp,
                    contentPadding = PaddingValues(0.dp)
                ) {
                    Icon(
                        imageVector = Icons.Rounded.PlayArrow,
                        contentDescription = stringResource(R.string.action_continue),
                        modifier = Modifier.size(32.dp)
                    )
                }
            }
        }
    }
}

/** Only this bounded panel can scroll; active play has no scroll container. */
@Composable
private fun GameBottomPanel(
    uiState: GameUiState,
    onEvent: (GameUiEvent) -> Unit,
    compact: Boolean,
    modifier: Modifier = Modifier,
    keyboardColumns: Int? = null
) {
    if (!uiState.endGame && !uiState.advancedHintMode) {
        GameControls(uiState, onEvent, modifier, compact, keyboardColumns)
    } else {
        Box(modifier.verticalScroll(rememberScrollState())) {
            if (uiState.advancedHintMode) {
                GameHintContent(uiState, onEvent)
            } else {
                AfterGameStats(
                    modifier = Modifier.fillMaxWidth(),
                    difficulty = uiState.gameDifficulty,
                    type = uiState.gameType,
                    hintsUsed = uiState.hintsUsed,
                    mistakesMade = uiState.mistakesMade,
                    mistakesLimit = uiState.settings.mistakesLimit,
                    mistakesLimitCount = uiState.mistakesCount,
                    giveUp = uiState.giveUp,
                    notesTaken = uiState.notesTaken,
                    records = uiState.allRecords,
                    timeText = uiState.timeText,
                    onRestart = if (uiState.giveUp) {
                        { onEvent(GameUiEvent.ShowRestartDialog) }
                    } else {
                        null
                    },
                    onBackToLobby = { onEvent(GameUiEvent.NavigateBack) }
                )
            }
        }
    }
}

/** The slot's measured height is independent of Draft/Erase visibility and its transition. */
@Composable
private fun GameModeStatusSlot(uiState: GameUiState) {
    Box(Modifier.fillMaxWidth().height(30.dp), contentAlignment = Alignment.Center) {
        androidx.compose.animation.AnimatedVisibility(
            visible = !uiState.endGame && (uiState.notesToggled || uiState.eraseButtonToggled),
            enter = fadeIn() + scaleIn(initialScale = 0.94f),
            exit = fadeOut()
        ) {
            ActiveGameModes(notesMode = uiState.notesToggled, eraseMode = uiState.eraseButtonToggled)
        }
    }
}

@Composable
private fun GameHintContent(uiState: GameUiState, onEvent: (GameUiEvent) -> Unit) {
    if (uiState.advancedHintLoading) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(12.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            CircularProgressIndicator()
            TextButton(onClick = { onEvent(GameUiEvent.CancelAdvancedHint) }) {
                Text(stringResource(R.string.action_cancel))
            }
        }
    } else {
        val hintData = uiState.advancedHintData
        AdvancedHintContainer(
            advancedHintData = hintData ?: AdvancedHintData(
                titleRes = R.string.advanced_hint_no_hint_title,
                textResWithArg = R.string.advanced_hint_no_hint to emptyList(),
                targetCell = Cell(-1, -1),
                helpCells = emptyList()
            ),
            onApplyClick = if (hintData != null) {
                { onEvent(GameUiEvent.ApplyAdvancedHint) }
            } else {
                null
            },
            onBackClick = { onEvent(GameUiEvent.CancelAdvancedHint) },
            onSettingsClick = { onEvent(GameUiEvent.OpenHintSettings) }
        )
    }
}

@Composable
private fun GameControls(
    uiState: GameUiState,
    onEvent: (GameUiEvent) -> Unit,
    modifier: Modifier = Modifier,
    compact: Boolean = false,
    keyboardColumns: Int? = null
) {
    Column(
        modifier = modifier,
        verticalArrangement = if (uiState.settings.funKeyboardOverNum) ReverseArrangement else Arrangement.Top
    ) {
        DefaultGameKeyboard(
            size = uiState.size,
            remainingUses = uiState.remainingUsesList.takeIf { uiState.settings.remainingUse },
            onClick = { onEvent(GameUiEvent.NumberTapped(it)) },
            onLongClick = { onEvent(GameUiEvent.NumberTapped(it, longTap = true)) },
            selected = uiState.digitFirstNumber,
            notesMode = uiState.notesToggled,
            compact = compact,
            columns = keyboardColumns
        )
        Row(
            horizontalArrangement = Arrangement.spacedBy(if (compact) 5.dp else 8.dp),
            modifier = Modifier.padding(vertical = 4.dp)
        ) {
            Box(modifier = Modifier.weight(1f)) {
                UndoRedoMenu(
                    expanded = uiState.showUndoRedoMenu,
                    onDismiss = { onEvent(GameUiEvent.SetUndoRedoMenuVisible(false)) },
                    onRedoClick = { onEvent(GameUiEvent.ToolbarClicked(ToolBarItem.Redo)) }
                )
                ToolbarItem(
                    compact = compact,
                    painter = painterResource(R.drawable.ic_round_undo_24),
                    contentDescription = stringResource(R.string.toolbar_undo_description),
                    label = stringResource(R.string.toolbar_undo),
                    hasSubmenu = true,
                    onClick = { onEvent(GameUiEvent.ToolbarClicked(ToolBarItem.Undo)) },
                    onLongClick = { onEvent(GameUiEvent.SetUndoRedoMenuVisible(true)) }
                )
            }
            if (!uiState.settings.disableHints) {
                ToolbarItem(
                    compact = compact,
                    modifier = Modifier.weight(1f),
                    painter = painterResource(R.drawable.ic_lightbulb_stars_24),
                    contentDescription = stringResource(R.string.toolbar_hint_description),
                    label = stringResource(R.string.toolbar_hint),
                    onClick = { onEvent(GameUiEvent.ToolbarClicked(ToolBarItem.Hint)) }
                )
            }
            Box(modifier = Modifier.weight(1f)) {
                NotesMenu(
                    expanded = uiState.showNotesMenu,
                    onDismiss = { onEvent(GameUiEvent.SetNotesMenuVisible(false)) },
                    onComputeNotesClick = { onEvent(GameUiEvent.ComputeNotes) },
                    onClearNotesClick = { onEvent(GameUiEvent.ClearNotes) },
                    renderNotes = uiState.renderNotes,
                    onRenderNotesClick = { onEvent(GameUiEvent.ToggleRenderNotes) }
                )
                ToolbarItem(
                    compact = compact,
                    painter = painterResource(R.drawable.ic_round_edit_24),
                    contentDescription = stringResource(R.string.toolbar_notes_description),
                    label = stringResource(R.string.toolbar_notes),
                    hasSubmenu = true,
                    toggled = uiState.notesToggled,
                    onClick = { onEvent(GameUiEvent.ToolbarClicked(ToolBarItem.Note)) },
                    onLongClick = { onEvent(GameUiEvent.SetNotesMenuVisible(true)) }
                )
            }
            ToolbarItem(
                compact = compact,
                modifier = Modifier.weight(1f),
                painter = painterResource(R.drawable.ic_eraser_24),
                contentDescription = stringResource(R.string.toolbar_erase_description),
                label = stringResource(R.string.toolbar_erase),
                toggled = uiState.eraseButtonToggled,
                onClick = { onEvent(GameUiEvent.ToolbarClicked(ToolBarItem.Remove)) },
                onLongClick = { onEvent(GameUiEvent.ToggleEraseMode) }
            )
            if (uiState.settings.advancedHintEnabled) {
                ToolbarItem(
                    compact = compact,
                    modifier = Modifier.weight(1f),
                    painter = rememberVectorPainter(Icons.Rounded.AutoAwesome),
                    contentDescription = stringResource(R.string.advanced_hint_title),
                    label = stringResource(R.string.toolbar_smart_hint),
                    onClick = { onEvent(GameUiEvent.RequestAdvancedHint) }
                )
            }
        }
    }
}

@Composable
private fun GameLifeHearts(mistakes: Int, lostHeartIndex: Int? = null, shakeFraction: Float = 1f) {
    val shakePx = with(LocalDensity.current) { 7.dp.toPx() } * dampedShake(shakeFraction)
    val description = stringResource(
        R.string.mistakes_number_out_of,
        mistakes,
        PreferencesConstants.MISTAKES_LIMIT
    )
    Surface(
        modifier = Modifier.clearAndSetSemantics { contentDescription = description },
        shape = RoundedCornerShape(12.dp),
        color = MaterialTheme.colorScheme.surfaceContainerHigh
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(3.dp)
        ) {
            repeat(PreferencesConstants.MISTAKES_LIMIT) { life ->
                val remaining = life < (PreferencesConstants.MISTAKES_LIMIT - mistakes).coerceAtLeast(0)
                Icon(
                    imageVector = if (remaining) Icons.Rounded.Favorite else Icons.Rounded.FavoriteBorder,
                    contentDescription = null,
                    tint = if (remaining || life == lostHeartIndex) MaterialTheme.colorScheme.error.copy(alpha = 0.85f)
                    else MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.3f),
                    modifier = Modifier.size(16.dp).graphicsLayer {
                        val active = life == lostHeartIndex
                        translationX = if (active) shakePx else 0f
                        val pulse = if (active) 1f + 0.22f * sin(shakeFraction * Math.PI).toFloat() else 1f
                        scaleX = pulse
                        scaleY = pulse
                    }
                )
            }
        }
    }
}

private fun dampedShake(progress: Float): Float =
    sin(progress * Math.PI * 6).toFloat() * (1f - progress)

@Composable
private fun ActiveGameModes(notesMode: Boolean, eraseMode: Boolean) {
    Box(Modifier.semantics { liveRegion = LiveRegionMode.Polite }) {
        when {
            eraseMode -> GameModePill(stringResource(R.string.toolbar_erase_banner_hint), erase = true)
            notesMode -> GameModePill(stringResource(R.string.toolbar_notes_banner_hint), erase = false)
        }
    }
}

@Composable
private fun GameModePill(label: String, erase: Boolean) {
    val colors = MaterialTheme.colorScheme
    Surface(
        shape = CircleShape,
        color = if (erase) colors.errorContainer else colors.secondaryContainer,
        contentColor = if (erase) colors.onErrorContainer else colors.onSecondaryContainer,
        border = BorderStroke(1.dp, (if (erase) colors.error else colors.secondary).copy(alpha = 0.35f)),
        shadowElevation = 3.dp
    ) {
        Row(
            modifier = Modifier.height(28.dp).padding(horizontal = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            if (erase) {
                Icon(painterResource(R.drawable.ic_eraser_24), contentDescription = null, modifier = Modifier.size(16.dp))
            } else {
                Icon(Icons.Rounded.Edit, contentDescription = null, modifier = Modifier.size(16.dp))
            }
            Text(label, style = MaterialTheme.typography.labelMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
fun TopBoardSection(
    text: String,
    modifier: Modifier = Modifier,
    icon: ImageVector? = null,
    isError: Boolean = false,
    muted: Boolean = false
) {
    val colors = MaterialTheme.colorScheme
    val contentColor = if (isError) colors.onErrorContainer else colors.onSurfaceVariant
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(12.dp),
        color = if (isError) colors.errorContainer else colors.surfaceContainerHigh,
        contentColor = contentColor.copy(alpha = if (muted) 0.6f else 1f)
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            if (icon != null) {
                Icon(icon, contentDescription = null, modifier = Modifier.size(16.dp))
            }
            Text(
                text = text,
                style = MaterialTheme.typography.labelLarge.tabularNumbers(),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

@Composable
fun OnLifecycleEvent(onEvent: (owner: LifecycleOwner, event: Lifecycle.Event) -> Unit) {
    val eventHandler = rememberUpdatedState(onEvent)
    val lifecycleOwner = rememberUpdatedState(LocalLifecycleOwner.current)

    DisposableEffect(lifecycleOwner.value) {
        val lifecycle = lifecycleOwner.value.lifecycle
        val observer = LifecycleEventObserver { owner, event ->
            eventHandler.value(owner, event)
        }
        lifecycle.addObserver(observer)
        onDispose { lifecycle.removeObserver(observer) }
    }
}

@Composable
fun KeepScreenOn() = AndroidView({ View(it).apply { keepScreenOn = true } })
