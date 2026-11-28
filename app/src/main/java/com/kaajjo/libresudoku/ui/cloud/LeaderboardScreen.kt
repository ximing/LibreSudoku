package com.kaajjo.libresudoku.ui.cloud

import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.EmojiEvents
import androidx.compose.material.icons.rounded.Leaderboard
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.kaajjo.libresudoku.R
import com.kaajjo.libresudoku.core.cloud.CloudUser
import com.kaajjo.libresudoku.core.cloud.LeaderboardEntryDto
import com.kaajjo.libresudoku.destinations.AccountScreenDestination
import com.kaajjo.libresudoku.ui.components.AnimatedNavigation
import com.kaajjo.libresudoku.ui.components.GameBackdrop
import com.kaajjo.libresudoku.ui.components.GameIconPillButton
import com.kaajjo.libresudoku.ui.components.GameTopBar
import com.kaajjo.libresudoku.ui.components.TactileGameButton
import com.kaajjo.libresudoku.ui.components.TactileSurfaceCard
import com.kaajjo.libresudoku.ui.theme.tabularNumbers
import com.ramcosta.composedestinations.annotation.Destination
import com.ramcosta.composedestinations.navigation.DestinationsNavigator
import java.text.NumberFormat
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale

@Destination(style = AnimatedNavigation::class)
@Composable
fun LeaderboardScreen(initialTab: Int = 0, viewModel: LeaderboardViewModel = hiltViewModel(), navigator: DestinationsNavigator) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val session by viewModel.session.collectAsStateWithLifecycle()
    LaunchedEffect(initialTab) { viewModel.initialize(initialTab) }
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { viewModel.refresh() }
    CompositionLocalProvider(LocalContentColor provides MaterialTheme.colorScheme.onSurface) {
        GameBackdrop(showGridWatermark = false) {
            Scaffold(
                containerColor = Color.Transparent,
                contentWindowInsets = WindowInsets(0, 0, 0, 0),
                topBar = {
                    GameTopBar(
                        modifier = Modifier.statusBarsPadding(),
                        title = stringResource(R.string.leaderboard_title),
                        navigationIcon = {
                            GameIconPillButton(Icons.AutoMirrored.Rounded.ArrowBack, stringResource(R.string.action_cancel), { navigator.popBackStack() })
                        },
                        actions = {
                            IconButton(onClick = viewModel::refresh, enabled = !state.loading) {
                                Icon(Icons.Rounded.Refresh, stringResource(R.string.action_retry))
                            }
                        }
                    )
                },
                bottomBar = {
                    Box(Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 20.dp, vertical = 12.dp), contentAlignment = Alignment.Center) {
                        MyRankBar(session.user, state, { navigator.navigate(AccountScreenDestination()) }, Modifier.widthIn(max = 600.dp))
                    }
                }
            ) { padding ->
                Box(Modifier.fillMaxSize().padding(padding).consumeWindowInsets(padding), contentAlignment = Alignment.TopCenter) {
                    LazyColumn(
                        modifier = Modifier.widthIn(max = 640.dp).fillMaxWidth(),
                        contentPadding = PaddingValues(horizontal = 20.dp, vertical = 16.dp),
                        verticalArrangement = Arrangement.spacedBy(14.dp)
                    ) {
                        item {
                            Row(Modifier.fillMaxWidth().selectableGroup(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                listOf(R.string.leaderboard_tab_daily, R.string.leaderboard_tab_classic, R.string.leaderboard_tab_streak).forEachIndexed { index, label ->
                                    LeaderboardChoice(stringResource(label), state.tab == index, { viewModel.selectTab(index) }, Modifier.weight(1f), Role.Tab)
                                }
                            }
                        }
                        if (state.tab == 1) item { LeaderboardFilters(state, viewModel) }
                        item {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                                if (state.tab == 0) {
                                    val locale = LocalConfiguration.current.locales[0]
                                    LeaderboardBadge(state.date.format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(locale)))
                                }
                                if (!state.loading && state.error == null) {
                                    LeaderboardBadge(stringResource(R.string.leaderboard_players_count, state.response?.totalPlayers ?: 0))
                                }
                            }
                        }
                        when {
                            state.loading -> item {
                                Box(Modifier.fillMaxWidth().padding(vertical = 72.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                            }
                            state.error != null -> item {
                                TactileSurfaceCard(Modifier.fillMaxWidth()) {
                                    Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                                        Text(state.error.orEmpty().ifBlank { stringResource(R.string.cloud_server_failed) }, color = MaterialTheme.colorScheme.error)
                                        TactileGameButton(viewModel::refresh, Modifier.fillMaxWidth()) { Text(stringResource(R.string.action_retry)) }
                                    }
                                }
                            }
                            state.response?.entries.isNullOrEmpty() -> item {
                                TactileSurfaceCard(Modifier.fillMaxWidth()) {
                                    Column(
                                        Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 48.dp),
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                        verticalArrangement = Arrangement.spacedBy(16.dp)
                                    ) {
                                        Icon(Icons.Rounded.Leaderboard, null, Modifier.size(40.dp), tint = MaterialTheme.colorScheme.primary)
                                        Text(stringResource(R.string.leaderboard_empty), style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center)
                                    }
                                }
                            }
                            else -> {
                                val entries = state.response!!.entries
                                item { LeaderboardPodium(entries.take(3), state.tab) }
                                items(entries.drop(3), key = { it.userId }) { entry -> LeaderboardRankRow(entry, state.tab) }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun LeaderboardChoice(label: String, selected: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier, role: Role = Role.RadioButton) {
    val background by animateColorAsState(
        if (selected) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainerHigh,
        label = "Leaderboard filter"
    )
    Surface(
        modifier = modifier.clip(RoundedCornerShape(14.dp)).selectable(selected, role = role, onClick = onClick),
        shape = RoundedCornerShape(14.dp),
        color = background,
        contentColor = if (selected) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurfaceVariant,
        border = BorderStroke(1.dp, if (selected) MaterialTheme.colorScheme.primary.copy(alpha = 0.45f) else MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.35f)),
        shadowElevation = 1.dp
    ) {
        Box(Modifier.heightIn(min = 42.dp).padding(horizontal = 8.dp, vertical = 10.dp), contentAlignment = Alignment.Center) {
            Text(label, style = MaterialTheme.typography.labelMedium, textAlign = TextAlign.Center, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun LeaderboardFilters(state: LeaderboardUiState, viewModel: LeaderboardViewModel) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        FlowRow(Modifier.fillMaxWidth().selectableGroup(), maxItemsInEachRow = 4, horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            viewModel.difficulties.forEach { difficulty ->
                LeaderboardChoice(stringResource(difficulty.resName), state.difficulty == difficulty, { viewModel.selectDifficulty(difficulty) }, Modifier.weight(1f))
            }
        }
        FlowRow(Modifier.fillMaxWidth().selectableGroup(), maxItemsInEachRow = 3, horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            viewModel.types.forEach { type ->
                LeaderboardChoice(stringResource(type.resName), state.type == type, { viewModel.selectType(type) }, Modifier.weight(1f))
            }
        }
    }
}

@Composable
private fun LeaderboardBadge(label: String) {
    Surface(shape = CircleShape, color = MaterialTheme.colorScheme.surfaceContainerHigh) {
        Text(label, Modifier.padding(horizontal = 12.dp, vertical = 7.dp), style = MaterialTheme.typography.labelSmall.tabularNumbers(), color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun LeaderboardPodium(entries: List<LeaderboardEntryDto>, tab: Int) {
    val order = if (entries.size >= 3) listOf(entries[1], entries[0], entries[2]) else entries
    val locale = LocalConfiguration.current.locales[0]
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally), verticalAlignment = Alignment.Bottom) {
        order.forEach { entry ->
            val medal = when (entry.rank) { 1 -> Color(0xFFD7B473); 2 -> Color(0xFFB8C6D6); else -> Color(0xFFC6997F) }
            val top = entry.rank == 1
            TactileSurfaceCard(
                modifier = if (entries.size == 1) Modifier.width(180.dp) else Modifier.weight(1f),
                shape = RoundedCornerShape(22.dp),
                containerColor = lerp(MaterialTheme.colorScheme.surfaceContainerLow, medal, 0.12f),
                borderColor = medal.copy(alpha = 0.65f),
                elevation = if (top) 5.dp else 2.dp
            ) {
                Column(
                    Modifier.fillMaxWidth().heightIn(min = if (top) 224.dp else 200.dp).padding(horizontal = 10.dp, vertical = 16.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterVertically)
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        Icon(Icons.Rounded.EmojiEvents, null, Modifier.size(18.dp), tint = medal)
                        Text("#${NumberFormat.getIntegerInstance(locale).format(entry.rank)}", style = MaterialTheme.typography.labelLarge.tabularNumbers())
                    }
                    CloudPlayerAvatar(entry.displayName, entry.avatarSeed, size = if (top) 48.dp else 40.dp)
                    Text(entry.displayName, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(score(entry, tab, locale), style = MaterialTheme.typography.titleLarge.tabularNumbers(), fontWeight = FontWeight.Bold)
                    if (tab == 2) {
                        Text(stringResource(R.string.leaderboard_wins_label, entry.gamesCompleted ?: 0), style = MaterialTheme.typography.labelSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
        }
    }
}

@Composable
private fun LeaderboardRankRow(entry: LeaderboardEntryDto, tab: Int) {
    val locale = LocalConfiguration.current.locales[0]
    TactileSurfaceCard(
        Modifier.fillMaxWidth(), shape = RoundedCornerShape(20.dp),
        containerColor = if (entry.isMe) MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.45f) else MaterialTheme.colorScheme.surfaceContainerLow,
        borderColor = if (entry.isMe) MaterialTheme.colorScheme.primary.copy(alpha = 0.45f) else MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.4f)
    ) {
        Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(NumberFormat.getIntegerInstance(locale).format(entry.rank), style = MaterialTheme.typography.titleSmall.tabularNumbers(), color = MaterialTheme.colorScheme.onSurfaceVariant)
            CloudPlayerAvatar(entry.displayName, entry.avatarSeed, size = 36.dp)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(entry.displayName, style = MaterialTheme.typography.titleSmall, fontWeight = if (entry.isMe) FontWeight.Bold else FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                val detail = if (tab == 2) stringResource(R.string.leaderboard_wins_label, entry.gamesCompleted ?: 0)
                    else listOfNotNull(entry.mistakes?.let { stringResource(R.string.mistakes_made, it) }, entry.hintsUsed?.let { stringResource(R.string.hints_used, it) }).joinToString(" · ")
                if (detail.isNotBlank()) Text(detail, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(score(entry, tab, locale), style = MaterialTheme.typography.titleMedium.tabularNumbers())
                if (tab == 2) Text(stringResource(R.string.leaderboard_daily_streak_label, entry.dailyStreak ?: 0), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

@Composable
private fun MyRankBar(user: CloudUser?, state: LeaderboardUiState, onAccount: () -> Unit, modifier: Modifier = Modifier) {
    val locale = LocalConfiguration.current.locales[0]
    TactileSurfaceCard(modifier.fillMaxWidth(), borderColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.3f), elevation = 5.dp) {
        if (user == null) {
            TactileGameButton(onAccount, Modifier.fillMaxWidth().padding(12.dp).height(52.dp), contentPadding = PaddingValues(12.dp)) {
                Text(stringResource(R.string.leaderboard_sign_in_cta))
            }
        } else {
            val mine = state.response?.myEntry
            Row(Modifier.fillMaxWidth().padding(14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                if (mine != null) Text("#${NumberFormat.getIntegerInstance(locale).format(mine.rank)}", style = MaterialTheme.typography.titleMedium.tabularNumbers())
                CloudPlayerAvatar(user.displayName, user.avatarSeed, size = 36.dp)
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(stringResource(if (mine != null || state.loading || state.error != null) R.string.leaderboard_my_rank else R.string.leaderboard_unranked), style = MaterialTheme.typography.titleSmall)
                    Text(user.displayName, style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                if (state.loading) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)
                else if (mine != null) Text(score(mine, state.tab, locale), style = MaterialTheme.typography.titleMedium.tabularNumbers())
                else if (state.error != null) Text("—", color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

private fun score(entry: LeaderboardEntryDto, tab: Int, locale: Locale): String {
    if (tab == 2) return NumberFormat.getIntegerInstance(locale).format(entry.dailyStreak ?: entry.currentStreak ?: 0)
    val seconds = (entry.durationMs ?: 0L).coerceAtLeast(0L) / 1000
    return String.format(locale, "%02d:%02d", seconds / 60, seconds % 60)
}
