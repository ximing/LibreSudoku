package com.kaajjo.libresudoku.ui.game

import android.text.format.DateUtils
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Cancel
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.EmojiEvents
import androidx.compose.material.icons.rounded.Flag
import androidx.compose.material.icons.rounded.Grade
import androidx.compose.material.icons.rounded.Lightbulb
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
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
import com.kaajjo.libresudoku.ui.theme.tabularNumbers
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
    modifier: Modifier = Modifier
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
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(22.dp),
        color = MaterialTheme.colorScheme.surfaceContainerLow
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Surface(
                    shape = CircleShape,
                    color = if (giveUp) MaterialTheme.colorScheme.secondaryContainer
                    else MaterialTheme.colorScheme.primaryContainer,
                    contentColor = if (giveUp) MaterialTheme.colorScheme.onSecondaryContainer
                    else MaterialTheme.colorScheme.onPrimaryContainer
                ) {
                    Icon(
                        imageVector = if (giveUp) Icons.Rounded.Flag else Icons.Rounded.EmojiEvents,
                        contentDescription = null,
                        modifier = Modifier.padding(12.dp).size(28.dp)
                    )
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
        }
    }
}

@Composable
private fun SummaryMetric(text: String, icon: ImageVector, modifier: Modifier = Modifier) {
    Surface(
        modifier = modifier.heightIn(min = 76.dp),
        shape = RoundedCornerShape(14.dp),
        color = MaterialTheme.colorScheme.surfaceContainerHigh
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
