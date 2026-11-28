package com.kaajjo.libresudoku.ui.game.components

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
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
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kaajjo.libresudoku.R
import com.kaajjo.libresudoku.ui.components.darken
import com.kaajjo.libresudoku.ui.theme.LibreSudokuTheme
import com.kaajjo.libresudoku.ui.util.LightDarkPreview

enum class ToolBarItem {
    Undo,
    Hint,
    Note,
    Remove,
    Redo
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun ToolbarItem(
    modifier: Modifier = Modifier,
    painter: Painter,
    toggled: Boolean = false,
    onClick: () -> Unit = { },
    onLongClick: () -> Unit = { },
    contentDescription: String? = null,
    label: String? = null,
    hasSubmenu: Boolean = false,
    compact: Boolean = false
) {
    val dark = MaterialTheme.colorScheme.background.luminance() < 0.2f
    val interactions = remember { MutableInteractionSource() }
    val pressed by interactions.collectIsPressedAsState()
    val capOffset by animateDpAsState(
        targetValue = if (pressed) 1.5.dp else 0.dp,
        animationSpec = spring(dampingRatio = Spring.DampingRatioMediumBouncy),
        label = "Action deck press"
    )
    val containerColor by animateColorAsState(
        targetValue = if (toggled) MaterialTheme.colorScheme.primaryContainer
        else MaterialTheme.colorScheme.surfaceContainerHigh,
        label = "Toolbar container"
    )
    val contentColor by animateColorAsState(
        targetValue = if (toggled) MaterialTheme.colorScheme.onPrimaryContainer
        else MaterialTheme.colorScheme.onSurface,
        label = "Toolbar content"
    )
    val shape = RoundedCornerShape(16.dp)
    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(if (compact) 46.dp else 56.dp)
            .shadow(if (toggled) 4.dp else 2.dp, shape, ambientColor = containerColor, spotColor = containerColor)
            .clip(shape)
            .background(if (dark) MaterialTheme.colorScheme.surfaceContainerLowest else containerColor.darken(0.22f))
            .semantics { selected = toggled }
            .combinedClickable(
                interactionSource = interactions,
                indication = androidx.compose.material3.ripple(),
                onClick = onClick,
                onLongClick = onLongClick
            ),
        propagateMinConstraints = true
    ) {
        Surface(
            modifier = Modifier.padding(bottom = 2.5.dp).offset(y = capOffset),
            shape = shape,
            color = containerColor,
            contentColor = contentColor,
            border = BorderStroke(
                if (toggled) 1.5.dp else 1.dp,
                if (toggled) MaterialTheme.colorScheme.primary
                else if (dark) MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.5f)
                else MaterialTheme.colorScheme.onSurface.copy(alpha = 0.08f)
            )
        ) {
            Box {
                Column(
                    modifier = Modifier.fillMaxWidth()
                        .background(Brush.verticalGradient(listOf(Color.White.copy(alpha = 0.10f), Color.Transparent)))
                        .padding(top = if (compact) 3.dp else 6.dp, bottom = if (compact) 6.dp else 8.dp, start = 2.dp, end = 2.dp),
                    verticalArrangement = Arrangement.spacedBy(if (compact) 1.dp else 2.dp, Alignment.CenterVertically),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Icon(
                        painter = painter,
                        contentDescription = contentDescription ?: label,
                        modifier = Modifier.size(if (compact) 20.dp else 22.dp),
                        tint = contentColor
                    )
                    if (label != null) {
                        Text(
                            label,
                            style = MaterialTheme.typography.labelSmall,
                            fontSize = if (compact) 10.sp else 11.sp,
                            lineHeight = if (compact) 12.sp else 14.sp,
                            color = contentColor,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
                if (hasSubmenu) {
                    Box(
                        Modifier.align(Alignment.TopEnd).padding(7.dp).size(3.dp)
                            .background(contentColor.copy(alpha = 0.45f), CircleShape)
                    )
                }
                if (toggled) {
                    Box(
                        Modifier.align(Alignment.BottomCenter)
                            .padding(bottom = if (compact) 2.dp else 4.dp)
                            .size(if (compact) 3.dp else 4.dp)
                            .background(MaterialTheme.colorScheme.primary, CircleShape)
                    )
                }
            }
        }
    }
}

@LightDarkPreview
@Composable
private fun KeyboardItemPreview() {
    LibreSudokuTheme {
        Surface {
            Row {
                ToolbarItem(
                    modifier = Modifier.weight(1f),
                    painter = painterResource(R.drawable.ic_round_edit_24),
                    label = stringResource(R.string.toolbar_notes),
                    hasSubmenu = true
                )
                ToolbarItem(
                    modifier = Modifier.weight(1f),
                    painter = painterResource(R.drawable.ic_round_edit_24),
                    label = stringResource(R.string.toolbar_notes),
                    hasSubmenu = true,
                    toggled = true
                )
            }
        }
    }
}
