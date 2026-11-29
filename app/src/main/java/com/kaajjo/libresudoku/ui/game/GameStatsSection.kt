package com.kaajjo.libresudoku.ui.game

import android.text.format.DateUtils
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Cancel
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.EmojiEvents
import androidx.compose.material.icons.rounded.Flag
import androidx.compose.material.icons.rounded.Grade
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Lightbulb
import androidx.compose.material.icons.rounded.Replay
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.kaajjo.libresudoku.R
import com.kaajjo.libresudoku.core.PreferencesConstants
import com.kaajjo.libresudoku.core.qqwing.GameDifficulty
import com.kaajjo.libresudoku.core.qqwing.GameType
import com.kaajjo.libresudoku.core.utils.toFormattedString
import com.kaajjo.libresudoku.data.database.model.Record
import com.kaajjo.libresudoku.ui.components.TactileGameButton
import com.kaajjo.libresudoku.ui.components.TactileSurfaceCard
import com.kaajjo.libresudoku.ui.theme.tabularNumbers
import kotlin.math.cos
import kotlin.math.sin
import kotlin.random.Random
import kotlin.time.toKotlinDuration

@Composable
fun AfterGameStats(
    difficulty: GameDifficulty,
    type: GameType,
    hintsUsed: Int,
    mistakesMade: Int,
    mistakesLimit: Boolean,
    mistakesLimitCount: Int,
    giveUp: Boolean,
    notesTaken: Int,
    records: List<Record>,
    timeText: String,
    modifier: Modifier = Modifier,
    onRestart: (() -> Unit)? = null,
    onBackToLobby: (() -> Unit)? = null
) {
    val result = stringResource(
        if (giveUp) {
            if (mistakesLimit && mistakesLimitCount >= PreferencesConstants.MISTAKES_LIMIT) {
                R.string.saved_game_mistakes_limit
            } else {
                R.string.saved_game_give_up
            }
        } else {
            R.string.game_completed
        }
    )
    TactileSurfaceCard(
        modifier = modifier,
        shape = RoundedCornerShape(22.dp),
        containerColor = MaterialTheme.colorScheme.surfaceContainerLow
    ) {
        Box {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Surface(
                        modifier = Modifier.size(64.dp),
                        shape = CircleShape,
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.25f)),
                        shadowElevation = 6.dp,
                        color = if (giveUp) MaterialTheme.colorScheme.secondaryContainer
                        else MaterialTheme.colorScheme.primaryContainer,
                        contentColor = if (giveUp) MaterialTheme.colorScheme.onSecondaryContainer
                        else MaterialTheme.colorScheme.onPrimaryContainer
                    ) {
                        Box(
                            modifier = Modifier.background(Brush.verticalGradient(listOf(Color.White.copy(alpha = 0.20f), Color.Transparent))),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(
                                imageVector = if (giveUp) Icons.Rounded.Flag else Icons.Rounded.EmojiEvents,
                                contentDescription = null,
                                modifier = Modifier.size(32.dp)
                            )
                        }
                    }
                    Text(
                        text = result,
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.weight(1f)
                    )
                }

                Text(stringResource(R.string.time), style = MaterialTheme.typography.titleSmall)
                val times = buildList {
                    add(stringResource(R.string.stat_time_current, timeText))
                    if (records.isNotEmpty()) {
                        add(stringResource(
                            R.string.stat_time_average,
                            DateUtils.formatElapsedTime(records.sumOf { it.time.seconds } / records.count())
                        ))
                        add(stringResource(
                            R.string.stat_time_best,
                            records.minBy { it.time }.time.toKotlinDuration().toFormattedString()
                        ))
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    times.forEach { time ->
                        SummaryMetric(time, Icons.Rounded.Schedule, Modifier.weight(1f))
                    }
                }

                Text(stringResource(R.string.statistics), style = MaterialTheme.typography.titleSmall)
                val metrics = listOf(
                    "${stringResource(difficulty.resName)} · ${stringResource(type.resName)}" to Icons.Rounded.Grade,
                    stringResource(R.string.hints_used, hintsUsed) to Icons.Rounded.Lightbulb,
                    stringResource(R.string.mistakes_made, mistakesMade) to Icons.Rounded.Cancel,
                    stringResource(R.string.notes_taken, notesTaken) to Icons.Rounded.Edit
                )
                metrics.chunked(2).forEach { row ->
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        row.forEach { (text, icon) ->
                            SummaryMetric(text, icon, Modifier.weight(1f))
                        }
                        if (row.size == 1) Spacer(Modifier.weight(1f))
                    }
                }
                if (giveUp && onRestart != null) {
                    TactileGameButton(
                        onClick = onRestart,
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(16.dp)
                    ) {
                        Icon(Icons.Rounded.Replay, contentDescription = null, modifier = Modifier.size(20.dp))
                        Spacer(Modifier.width(8.dp))
                        Text(stringResource(R.string.action_reset_game))
                    }
                }
                if (onBackToLobby != null) {
                    TactileGameButton(
                        onClick = onBackToLobby,
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(16.dp)
                    ) {
                        Icon(Icons.Rounded.Home, contentDescription = null, modifier = Modifier.size(20.dp))
                        Spacer(Modifier.width(8.dp))
                        Text(stringResource(R.string.nav_bar_home))
                    }
                }
            }
            if (!giveUp) {
                VictoryConfetti(Modifier.fillMaxWidth().height(160.dp).align(Alignment.TopCenter))
            }
        }
    }
}

@Composable
private fun SummaryMetric(text: String, icon: ImageVector, modifier: Modifier = Modifier) {
    TactileSurfaceCard(
        modifier = modifier.heightIn(min = 76.dp),
        shape = RoundedCornerShape(14.dp),
        containerColor = MaterialTheme.colorScheme.surfaceContainerHigh,
        elevation = 1.dp
    ) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                modifier = Modifier.size(18.dp),
                tint = MaterialTheme.colorScheme.primary.copy(alpha = 0.8f)
            )
            Text(text, style = MaterialTheme.typography.labelLarge.tabularNumbers())
        }
    }
}

@Composable
fun StatBox(
    text: @Composable () -> Unit,
    modifier: Modifier = Modifier,
    icon: @Composable () -> Unit = { }
) {
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(14.dp),
        color = MaterialTheme.colorScheme.surfaceContainerHigh
    ) {
        Row(
            modifier = Modifier.padding(vertical = 10.dp, horizontal = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            icon()
            text()
        }
    }
}

@Composable
fun StatBoxWithBottomPadding(
    text: @Composable () -> Unit,
    modifier: Modifier = Modifier,
    icon: @Composable () -> Unit = { }
) {
    StatBox(text = text, icon = icon, modifier = modifier.padding(bottom = 8.dp))
}

private data class ConfettiPiece(val angle: Float, val speed: Float, val spin: Float, val width: Float)

/** One finite burst, with animation reads restricted to the decorative drawing layer. */
@Composable
private fun VictoryConfetti(modifier: Modifier = Modifier) {
    val burst = remember { Animatable(0f) }
    val pieces = remember {
        val random = Random(31)
        List(42) {
            ConfettiPiece(
                angle = (-0.92f + random.nextFloat() * 0.84f) * Math.PI.toFloat(),
                speed = 110f + random.nextFloat() * 160f,
                spin = random.nextFloat() * 360f,
                width = 3f + random.nextFloat() * 3f
            )
        }
    }
    val colors = MaterialTheme.colorScheme
    val palette = listOf(colors.primary, colors.secondary, colors.tertiary, colors.primaryContainer)
    LaunchedEffect(Unit) {
        burst.animateTo(1f, animationSpec = tween(2200, easing = LinearEasing))
    }
    Canvas(modifier) {
        val progress = burst.value
        if (progress <= 0f || progress >= 1f) return@Canvas
        val flight = progress * 1.5f
        pieces.forEachIndexed { index, piece ->
            val distance = piece.speed.dp.toPx() * flight
            val origin = Offset(
                x = size.width * 0.5f + cos(piece.angle) * distance,
                y = 48.dp.toPx() + sin(piece.angle) * distance + 130.dp.toPx() * flight * flight
            )
            val color = palette[index % palette.size].copy(alpha = (1f - progress) * 0.85f)
            rotate(piece.spin + progress * 300f, pivot = origin) {
                if (index % 3 == 0) {
                    drawCircle(color, radius = piece.width.dp.toPx() * 0.55f, center = origin)
                } else {
                    drawRoundRect(
                        color = color,
                        topLeft = origin,
                        size = Size(piece.width.dp.toPx(), (piece.width * 1.8f).dp.toPx()),
                        cornerRadius = CornerRadius(1.dp.toPx())
                    )
                }
            }
        }
    }
}
