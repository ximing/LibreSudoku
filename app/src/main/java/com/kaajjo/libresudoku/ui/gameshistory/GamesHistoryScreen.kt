package com.kaajjo.libresudoku.ui.gameshistory

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ArrowDownward
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.rememberTopAppBarState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.kaajjo.libresudoku.R
import com.kaajjo.libresudoku.core.qqwing.GameDifficulty
import com.kaajjo.libresudoku.core.qqwing.GameType
import com.kaajjo.libresudoku.core.utils.toFormattedString
import com.kaajjo.libresudoku.data.database.model.SavedGame
import com.kaajjo.libresudoku.data.database.model.SudokuBoard
import com.kaajjo.libresudoku.data.datastore.AppSettingsManager
import com.kaajjo.libresudoku.destinations.SavedGameScreenDestination
import com.kaajjo.libresudoku.ui.components.AnimatedIconFilterChip
import com.kaajjo.libresudoku.ui.components.AnimatedNavigation
import com.kaajjo.libresudoku.ui.components.EmptyScreen
import com.kaajjo.libresudoku.ui.components.GameBackdrop
import com.kaajjo.libresudoku.ui.components.GameProgressBar
import com.kaajjo.libresudoku.ui.components.ScrollbarLazyColumn
import com.kaajjo.libresudoku.ui.components.TactileSurfaceCard
import com.kaajjo.libresudoku.ui.components.board.BoardPreview
import com.kaajjo.libresudoku.ui.components.calculateBoardCompletion
import com.kaajjo.libresudoku.ui.theme.tabularNumbers
import com.kaajjo.libresudoku.ui.util.disableSplitMotionEvents
import com.materialkolor.ktx.harmonize
import com.ramcosta.composedestinations.annotation.Destination
import com.ramcosta.composedestinations.navigation.DestinationsNavigator
import kotlinx.coroutines.launch
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import kotlin.math.sqrt
import kotlin.time.toKotlinDuration

@Destination(style = AnimatedNavigation::class)
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun GamesHistoryScreen(
    viewModel: HistoryViewModel = hiltViewModel(),
    navigator: DestinationsNavigator
) {
    val coroutineScope = rememberCoroutineScope()
    val scrollBehavior = TopAppBarDefaults.pinnedScrollBehavior(rememberTopAppBarState())
    var filterBottomSheet by rememberSaveable { mutableStateOf(false) }

    GameBackdrop(showGridWatermark = false) {
        Scaffold(
            modifier = Modifier
                .nestedScroll(scrollBehavior.nestedScrollConnection),
            containerColor = Color.Transparent,
            contentWindowInsets = WindowInsets.statusBars,
            topBar = {
                TopAppBar(
                    title = { Text(stringResource(R.string.history_title)) },
                    colors = TopAppBarDefaults.topAppBarColors(containerColor = Color.Transparent),
                    navigationIcon = {
                        IconButton(onClick = { navigator.popBackStack() }) {
                            Icon(
                                painter = painterResource(R.drawable.ic_round_arrow_back_24),
                                contentDescription = stringResource(R.string.nav_back)
                            )
                        }
                    },
                    actions = {
                        IconButton(onClick = {
                            coroutineScope.launch {
                                filterBottomSheet = true
                            }
                        }) {
                            Icon(
                                painter = painterResource(R.drawable.ic_round_filter_list_24),
                                contentDescription = stringResource(R.string.filter_label)
                            )
                        }
                    },
                    scrollBehavior = scrollBehavior
                )
            },
        ) { innerPadding ->
            val games by viewModel.games.collectAsState(initial = emptyMap())
            val dateFormat by viewModel.dateFormat.collectAsStateWithLifecycle("")

            if (games.isNotEmpty()) {
                Column(
                    modifier = Modifier
                        .padding(innerPadding)
                        .navigationBarsPadding()
                ) {
                    val lazyListState = rememberLazyListState()
                    var filteredAndSortedBoards by remember {
                        mutableStateOf(
                            emptyList<Pair<SavedGame, SudokuBoard>>()
                        )
                    }
                    LaunchedEffect(
                        games,
                        viewModel.sortType,
                        viewModel.sortEntry,
                        viewModel.filterDifficulties,
                        viewModel.filterGameTypes,
                        viewModel.filterByGameState
                    ) {
                        filteredAndSortedBoards = viewModel.applySortAndFilter(games.toList())
                        lazyListState.animateScrollToItem(0)
                    }

                    ScrollbarLazyColumn(
                        modifier = Modifier
                            .disableSplitMotionEvents(),
                        state = lazyListState,
                        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        itemsIndexed(
                            filteredAndSortedBoards,
                            key = { _, game -> game.first.uid }
                        ) { _, game ->
                            SudokuHistoryItem(
                                board = game.first.currentBoard,
                                savedGame = game.first,
                                difficulty = stringResource(game.second.difficulty.resName),
                                type = stringResource(game.second.type.resName),
                                onClick = {
                                    navigator.navigate(SavedGameScreenDestination(gameUid = game.first.uid))
                                },
                                dateTimeFormatter = AppSettingsManager.dateFormat(dateFormat),
                                date = game.first.startedAt
                            )
                        }
                    }
                }
            } else {
                EmptyScreen(
                    text = stringResource(R.string.history_no_games),
                    modifier = Modifier.padding(innerPadding).navigationBarsPadding()
                )
            }
        }
    }

    if (filterBottomSheet) {
        ModalBottomSheet(onDismissRequest = { filterBottomSheet = false }) {
            Column(
                modifier = Modifier
                    .verticalScroll(rememberScrollState())
                    .padding(vertical = 16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text(
                    text = stringResource(R.string.sort_label),
                    style = MaterialTheme.typography.titleSmall,
                    color = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.padding(horizontal = 16.dp)
                )
                LazyRow(
                    contentPadding = PaddingValues(horizontal = 16.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    item {
                        val iconRotation by animateFloatAsState(
                            if (viewModel.sortType == SortType.Descending) {
                                0f
                            } else {
                                180f
                            }, label = ""
                        )
                        IconButton(onClick = {
                            viewModel.sortType = if (viewModel.sortType == SortType.Ascending) SortType.Descending else SortType.Ascending
                        }) {
                            Icon(
                                modifier = Modifier.rotate(iconRotation),
                                imageVector = Icons.Rounded.ArrowDownward,
                                contentDescription = null
                            )
                        }
                    }
                    items(enumValues<SortEntry>().toList()) {
                        FilterChip(
                            selected = it == viewModel.sortEntry,
                            label = { Text(stringResource(it.resName)) },
                            onClick = {
                                viewModel.selectSortEntry(it)
                            }
                        )
                    }
                }
                Text(
                    text = stringResource(R.string.filter_label),
                    style = MaterialTheme.typography.titleSmall,
                    color = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.padding(horizontal = 16.dp)
                )
                LazyRow(
                    contentPadding = PaddingValues(horizontal = 16.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    items(
                        listOf(
                            GameDifficulty.Easy,
                            GameDifficulty.Moderate,
                            GameDifficulty.Hard,
                            GameDifficulty.Challenge,
                            GameDifficulty.Custom,
                        )
                    ) {
                        AnimatedIconFilterChip(
                            selected = viewModel.filterDifficulties.contains(it),
                            label = stringResource(it.resName),
                            onClick = {
                                viewModel.selectFilter(it)
                            }
                        )
                    }
                }
                LazyRow(
                    contentPadding = PaddingValues(horizontal = 16.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    items(
                        listOf(
                            GameType.Default9x9,
                            GameType.Default6x6,
                            GameType.Default12x12,
                            GameType.Killer9x9,
                            GameType.Killer12x12,
                            GameType.Killer6x6
                        )
                    ) {
                        AnimatedIconFilterChip(
                            selected = viewModel.filterGameTypes.contains(it),
                            label = stringResource(it.resName),
                            onClick = {
                                viewModel.selectFilter(it)
                            }
                        )
                    }
                }
                LazyRow(
                    contentPadding = PaddingValues(horizontal = 16.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    items(
                        listOf(
                            GameStateFilter.All,
                            GameStateFilter.Completed,
                            GameStateFilter.InProgress,
                        )
                    ) {
                        FilterChip(
                            selected = it == viewModel.filterByGameState,
                            label = { Text(stringResource(it.resName)) },
                            onClick = {
                                viewModel.selectFilter(it)
                            }
                        )
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SudokuHistoryItem(
    board: String,
    difficulty: String,
    type: String,
    savedGame: SavedGame,
    modifier: Modifier = Modifier,
    onClick: () -> Unit = { },
    dateTimeFormatter: DateTimeFormatter,
    date: ZonedDateTime?
) {
    TactileSurfaceCard(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(20.dp),
        containerColor = MaterialTheme.colorScheme.surfaceContainerLow
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clickable(onClick = onClick)
                .padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Box(
                    modifier = Modifier
                        .size(108.dp)
                        .clip(RoundedCornerShape(12.dp))
                ) {
                    BoardPreview(
                        size = sqrt(board.length.toFloat()).toInt(),
                        boardString = board
                    )
                }
                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Text(
                        text = "$difficulty $type",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold
                    )
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Schedule,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp),
                            tint = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Text(
                            text = stringResource(
                                R.string.history_item_time,
                                savedGame.timer
                                    .toKotlinDuration()
                                    .toFormattedString()
                            ),
                            style = MaterialTheme.typography.bodyMedium.tabularNumbers(),
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                    if (date != null) {
                        val startedAtDate = remember(date, dateTimeFormatter) {
                            date.format(dateTimeFormatter)
                        }
                        val startedAtTime = remember(date) {
                            date.format(DateTimeFormatter.ofPattern("HH:mm"))
                        }
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(
                                text = startedAtDate,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            Text(
                                text = startedAtTime,
                                style = MaterialTheme.typography.bodySmall.tabularNumbers(),
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }

                    Text(
                        text = stringResource(R.string.history_item_id, savedGame.uid),
                        style = MaterialTheme.typography.bodySmall.tabularNumbers(),
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    if (savedGame.canContinue) {
                        ColorfulBadge(
                            text = stringResource(R.string.can_continue_label),
                            shape = CircleShape
                        )
                    }
                }
            }
            GameProgressBar(progress = calculateBoardCompletion(board), height = 4.dp)
        }
    }
}


@Composable
fun ColorfulBadge(
    text: String,
    modifier: Modifier = Modifier,
    foreground: Color = MaterialTheme.colorScheme.onPrimaryContainer,
    background: Color = MaterialTheme.colorScheme.primaryContainer.harmonize(other = Color.Green),
    style: TextStyle = MaterialTheme.typography.labelSmall,
    shape: Shape = CircleShape
) {
    Box(
        modifier = modifier
            .background(
                color = background,
                shape = shape
            )
            .padding(vertical = 5.dp, horizontal = 10.dp)
    ) {
        Text(
            text = text,
            style = style,
            color = foreground
        )
    }
}
