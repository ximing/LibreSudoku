package com.kaajjo.libresudoku.ui.game.components

import android.view.HapticFeedbackConstants
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.ripple
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.invisibleToUser
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kaajjo.libresudoku.core.qqwing.GameType
import com.kaajjo.libresudoku.ui.components.darken
import com.kaajjo.libresudoku.ui.theme.LibreSudokuTheme
import com.kaajjo.libresudoku.ui.theme.tabularNumbers
import com.kaajjo.libresudoku.ui.util.LightDarkPreview

@OptIn(ExperimentalFoundationApi::class, ExperimentalComposeUiApi::class)
@Composable
fun KeyboardItem(
    modifier: Modifier = Modifier,
    number: Int,
    remainingUses: Int? = null,
    onClick: (Int) -> Unit,
    onLongClick: (Int) -> Unit = { },
    selected: Boolean = false,
    hide: Boolean = false,
    notesMode: Boolean = false,
    compact: Boolean = false
) {
    val dark = MaterialTheme.colorScheme.background.luminance() < 0.2f
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val pressOffset by animateDpAsState(
        targetValue = if (pressed && !hide) 2.dp else 0.dp,
        animationSpec = spring(dampingRatio = Spring.DampingRatioMediumBouncy),
        label = "Ceramic number key press"
    )
    val lipAlpha by animateFloatAsState(if (hide) 0f else 1f, label = "Number key lip")
    val rimColor by animateColorAsState(
        targetValue = when {
            selected -> MaterialTheme.colorScheme.primary.copy(alpha = 0.75f)
            notesMode -> MaterialTheme.colorScheme.secondary.copy(alpha = 0.65f)
            dark -> MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.5f)
            else -> MaterialTheme.colorScheme.onSurface.copy(alpha = 0.10f)
        },
        label = "Pencil key rim"
    )
    val containerColor by animateColorAsState(
        targetValue = if (selected) MaterialTheme.colorScheme.primaryContainer
        else MaterialTheme.colorScheme.surfaceContainerHigh,
        label = "Number key container"
    )
    val contentColor by animateColorAsState(
        targetValue = if (selected) MaterialTheme.colorScheme.onPrimaryContainer
        else MaterialTheme.colorScheme.onSurface,
        label = "Number key content"
    )
    val keyScale by animateFloatAsState(
        targetValue = if (selected && !hide) 1.03f else 1f,
        label = "Number key scale"
    )
    val keyAlpha by animateFloatAsState(
        targetValue = if (hide) 0.14f else 1f,
        label = "Number key visibility"
    )
    val localView = LocalView.current
    Box(
        modifier = modifier
            .height(if (compact) 44.dp else 56.dp)
            .graphicsLayer {
                scaleX = keyScale
                scaleY = keyScale
                alpha = keyAlpha
            }
            .shadow(if (hide) 0.dp else 2.dp, RoundedCornerShape(14.dp))
            .clip(RoundedCornerShape(14.dp))
            .background(
                (if (dark) MaterialTheme.colorScheme.surfaceContainerLowest else containerColor.darken(0.22f))
                    .copy(alpha = lipAlpha)
            )
            .semantics {
                this.selected = selected
                if (hide) invisibleToUser()
            }
            .combinedClickable(
                enabled = !hide,
                interactionSource = interactionSource,
                onClick = { onClick(number) },
                onLongClick = {
                    localView.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY)
                    onLongClick(number)
                },
                indication = ripple(bounded = true, color = MaterialTheme.colorScheme.primary)
            ),
        contentAlignment = Alignment.TopCenter,
        propagateMinConstraints = true
    ) {
        Surface(
            modifier = Modifier.padding(bottom = 3.dp).offset(y = pressOffset),
            shape = RoundedCornerShape(14.dp),
            color = containerColor,
            border = BorderStroke(1.dp, rimColor)
        ) {
            Column(
                modifier = Modifier.background(Brush.verticalGradient(listOf(Color.White.copy(alpha = 0.10f), Color.Transparent)))
                    .padding(vertical = if (compact) 2.dp else 4.dp, horizontal = 2.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center
            ) {
                Text(
                    text = number.toString(16).uppercase(),
                    style = MaterialTheme.typography.headlineSmall.tabularNumbers(),
                    color = contentColor,
                    fontWeight = FontWeight.Bold,
                    fontSize = when {
                        compact && remainingUses != null -> 22.sp
                        compact -> 26.sp
                        remainingUses != null -> 25.sp
                        else -> 30.sp
                    },
                    lineHeight = if (compact) 24.sp else 28.sp,
                    maxLines = 1
                )
                if (remainingUses != null) {
                    Text(
                        text = remainingUses.toString(),
                        style = MaterialTheme.typography.labelSmall.tabularNumbers(),
                        color = if (selected) contentColor.copy(alpha = 0.8f)
                        else MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = if (compact) 10.sp else 11.sp,
                        lineHeight = if (compact) 11.sp else 13.sp,
                        maxLines = 1
                    )
                }
            }
        }
    }
}

@Composable
fun DefaultGameKeyboard(
    modifier: Modifier = Modifier,
    itemModifier: Modifier = Modifier,
    remainingUses: List<Int>? = null,
    onClick: (Int) -> Unit,
    onLongClick: (Int) -> Unit,
    size: Int,
    selected: Int = 0,
    notesMode: Boolean = false,
    compact: Boolean = false,
    columns: Int? = null
) {
    val rowWidth = (columns ?: if (size == GameType.Default12x12.size) 6 else size).coerceIn(1, size)
    val rows = remember(size, rowWidth) {
        (1..size).toList().chunked(rowWidth)
    }
    Column(
        modifier = modifier,
        verticalArrangement = Arrangement.spacedBy(if (compact) 4.dp else 6.dp)
    ) {
        rows.forEach { numbers ->
            KeyboardRow(spacing = if (size == 9) 4.dp else 6.dp) {
                numbers.forEach { number ->
                    val remaining = remainingUses?.getOrNull(number - 1)
                    KeyboardItem(
                        modifier = itemModifier.weight(1f),
                        number = number,
                        onClick = onClick,
                        onLongClick = onLongClick,
                        remainingUses = remaining,
                        selected = number == selected,
                        hide = remaining != null && remaining <= 0,
                        notesMode = notesMode,
                        compact = compact
                    )
                }
                repeat(rowWidth - numbers.size) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
}

@Composable
private fun KeyboardRow(
    modifier: Modifier = Modifier,
    spacing: Dp = 4.dp,
    content: @Composable RowScope.() -> Unit
) {
    Row(
        modifier = modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(spacing),
        verticalAlignment = Alignment.CenterVertically,
        content = content
    )
}


@LightDarkPreview
@Composable
private fun KeyboardItemPreview() {
    LibreSudokuTheme {
        Surface {
            Row(
                horizontalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                KeyboardItem(
                    number = 1,
                    onClick = { }
                )
                KeyboardItem(
                    number = 1,
                    selected = true,
                    onClick = { }
                )
                KeyboardItem(
                    number = 1,
                    remainingUses = 5,
                    notesMode = true,
                    onClick = { }
                )
                KeyboardItem(
                    number = 1,
                    remainingUses = 0,
                    hide = true,
                    onClick = { }
                )
            }
        }
    }
}


@LightDarkPreview
@Composable
private fun KeyboardPreview9x9() {
    LibreSudokuTheme {
        Surface {
            DefaultGameKeyboard(
                onClick = { },
                onLongClick = { },
                size = 9,
                remainingUses = listOf(1, 2, 3, 4, 5, 6, 7, 8, 9)
            )
        }
    }
}

@LightDarkPreview
@Composable
private fun KeyboardPreview12x12() {
    LibreSudokuTheme {
        Surface {
            DefaultGameKeyboard(
                onClick = { },
                onLongClick = { },
                size = 12,
                remainingUses = listOf(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12)
            )
        }
    }
}

@LightDarkPreview
@Composable
private fun KeyboardPreviewCompactGrid() {
    LibreSudokuTheme {
        Surface {
            DefaultGameKeyboard(
                onClick = { },
                onLongClick = { },
                size = 9,
                columns = 3,
                compact = true,
                notesMode = true,
                remainingUses = listOf(1, 2, 3, 4, 5, 6, 7, 8, 9)
            )
        }
    }
}
