package com.kaajjo.libresudoku.ui.components

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.progressSemantics
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ProvideTextStyle
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import com.kaajjo.libresudoku.core.Cell
import com.kaajjo.libresudoku.core.qqwing.GameDifficulty

private val LocalGameBackdropActive = staticCompositionLocalOf { false }

/** Palette-driven atmosphere; the lower canvas remains the theme's unmodified background. */
@Composable
fun GameBackdrop(
    modifier: Modifier = Modifier,
    showGridWatermark: Boolean = true,
    content: @Composable BoxScope.() -> Unit
) {
    val colors = MaterialTheme.colorScheme
    val dark = colors.background.luminance() < 0.2f
    val glow = colors.primaryContainer.copy(alpha = if (dark) 0.22f else 0.28f)
    val watermark = colors.onSurface.copy(alpha = if (dark) 0.055f else 0.045f)
    val accent = if (dark) colors.primary.copy(alpha = 0.08f) else watermark
    // A screen inside the app shell inherits its full-height ambient layer. Restarting
    // that gradient below a top app bar would create a visible horizontal tonal seam.
    val inheritsBackdrop = LocalGameBackdropActive.current
    Box(
        modifier = modifier.fillMaxSize()
            .then(if (inheritsBackdrop) Modifier else Modifier.background(colors.background))
    ) {
        Canvas(Modifier.fillMaxSize()) {
            if (!inheritsBackdrop) {
                drawRect(
                    brush = Brush.radialGradient(
                        colors = listOf(glow, glow.copy(alpha = 0f)),
                        center = Offset(size.width * 0.3f, 0f),
                        radius = minOf(size.width * 0.95f, 400.dp.toPx()).coerceAtLeast(1f)
                    )
                )
            }
            if (showGridWatermark) {
                val gridSize = 132.dp.toPx()
                val gap = 5.dp.toPx()
                val cell = (gridSize - gap * 2f) / 3f
                val origin = Offset(size.width - gridSize - 20.dp.toPx(), 64.dp.toPx())
                for (row in 0..2) {
                    for (column in 0..2) {
                        val topLeft = origin + Offset(column * (cell + gap), row * (cell + gap))
                        drawRoundRect(
                            color = watermark,
                            topLeft = topLeft,
                            size = Size(cell, cell),
                            cornerRadius = CornerRadius(6.dp.toPx()),
                            style = Stroke(1.dp.toPx())
                        )
                        if (column == (row * 2) % 3) {
                            val inset = cell * 0.34f
                            drawRoundRect(
                                color = accent,
                                topLeft = topLeft + Offset(inset, inset),
                                size = Size(cell - inset * 2, cell - inset * 2),
                                cornerRadius = CornerRadius(2.dp.toPx())
                            )
                        }
                    }
                }
            }
        }
        CompositionLocalProvider(LocalGameBackdropActive provides true) { content() }
    }
}

/** Darken a palette colour without losing its alpha, for a matching sculpted lip. */
fun Color.darken(amount: Float): Color =
    lerp(this, Color.Black.copy(alpha = alpha), amount.coerceIn(0f, 1f))

@Composable
fun TactileGameButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    containerColor: Color = MaterialTheme.colorScheme.primary,
    contentColor: Color = MaterialTheme.colorScheme.onPrimary,
    lipColor: Color = containerColor.darken(0.28f),
    shape: RoundedCornerShape = RoundedCornerShape(18.dp),
    lipHeight: Dp = 4.dp,
    contentPadding: PaddingValues = PaddingValues(horizontal = 20.dp, vertical = 14.dp),
    content: @Composable RowScope.() -> Unit
) {
    val interactions = remember { MutableInteractionSource() }
    val pressed by interactions.collectIsPressedAsState()
    val lip = lipHeight.coerceAtLeast(0.dp)
    val capOffset by animateDpAsState(
        targetValue = if (pressed && enabled) (lip - 1.dp).coerceAtLeast(0.dp) else 0.dp,
        animationSpec = spring(
            dampingRatio = Spring.DampingRatioMediumBouncy,
            stiffness = Spring.StiffnessMedium
        ),
        label = "Tactile button press"
    )
    val colors = MaterialTheme.colorScheme
    val dark = colors.background.luminance() < 0.2f
    val capColor = if (enabled) containerColor else colors.onSurface.copy(alpha = 0.12f)
    val ink = if (enabled) contentColor else colors.onSurface.copy(alpha = 0.38f)
    val visibleLip = if (dark && lipColor.luminance() < 0.025f) {
        lerp(lipColor, colors.outlineVariant, 0.35f)
    } else {
        lipColor
    }
    Box(
        modifier = modifier
            .defaultMinSize(minWidth = 64.dp, minHeight = 52.dp)
            .shadow(if (enabled) 2.dp else 0.dp, shape)
            .clip(shape)
            .background(if (enabled) visibleLip else capColor.darken(0.12f))
            .clickable(
                interactionSource = interactions,
                indication = LocalIndication.current,
                enabled = enabled,
                role = Role.Button,
                onClick = onClick
            ),
        propagateMinConstraints = true
    ) {
        Surface(
            modifier = Modifier.padding(bottom = lip).offset(y = capOffset),
            shape = shape,
            color = capColor,
            contentColor = ink,
            border = if (dark) BorderStroke(1.dp, colors.outlineVariant.copy(alpha = 0.55f)) else null
        ) {
            Row(
                modifier = Modifier.topSheen(if (enabled) 0.16f else 0.04f).padding(contentPadding),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.Center
            ) {
                ProvideTextStyle(MaterialTheme.typography.labelLarge) { content() }
            }
        }
    }
}

@Composable
fun TactileSurfaceCard(
    modifier: Modifier = Modifier,
    shape: RoundedCornerShape = RoundedCornerShape(24.dp),
    containerColor: Color = MaterialTheme.colorScheme.surfaceContainerLow,
    borderColor: Color = MaterialTheme.colorScheme.outlineVariant.copy(
        alpha = if (MaterialTheme.colorScheme.background.luminance() < 0.2f) 0.6f else 0.45f
    ),
    elevation: Dp = 3.dp,
    content: @Composable ColumnScope.() -> Unit
) {
    val dark = MaterialTheme.colorScheme.background.luminance() < 0.2f
    Surface(
        modifier = modifier,
        shape = shape,
        color = containerColor,
        border = BorderStroke(1.dp, if (dark) borderColor.copy(alpha = maxOf(0.6f, borderColor.alpha)) else borderColor),
        shadowElevation = elevation,
        tonalElevation = 0.dp
    ) {
        Column(
            modifier = Modifier.topSheen(if (dark) 0.06f else 0.12f),
            content = content
        )
    }
}

/** Transparent HUD layout; the owning screen supplies its status-bar insets. */
@Composable
fun GameTopBar(
    modifier: Modifier = Modifier,
    title: String? = null,
    navigationIcon: @Composable () -> Unit = {},
    actions: @Composable RowScope.() -> Unit = {}
) {
    Row(
        modifier = modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp)
            .heightIn(min = 48.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        navigationIcon()
        if (title != null) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleMedium,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f).padding(horizontal = 4.dp)
            )
        } else {
            Spacer(Modifier.weight(1f))
        }
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            content = actions
        )
    }
}

/** A compact sculpted HUD control; the slot supports an icon, a label, or both. */
@Composable
fun GameIconPillButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    containerColor: Color = MaterialTheme.colorScheme.surfaceContainerHigh,
    contentColor: Color = MaterialTheme.colorScheme.onSurface,
    content: @Composable RowScope.() -> Unit
) {
    val colors = MaterialTheme.colorScheme
    Surface(
        onClick = onClick,
        modifier = modifier.defaultMinSize(minWidth = 48.dp, minHeight = 48.dp),
        enabled = enabled,
        shape = CircleShape,
        color = if (enabled) containerColor else colors.onSurface.copy(alpha = 0.12f),
        contentColor = if (enabled) contentColor else colors.onSurface.copy(alpha = 0.38f),
        border = BorderStroke(1.dp, colors.outlineVariant.copy(alpha = 0.45f)),
        shadowElevation = if (enabled) 2.dp else 0.dp,
        tonalElevation = 0.dp
    ) {
        Row(
            modifier = Modifier.topSheen(if (containerColor.luminance() < 0.5f) 0.04f else 0.12f)
                .padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally)
        ) {
            ProvideTextStyle(MaterialTheme.typography.labelLarge) { content() }
        }
    }
}

@Composable
fun GameIconPillButton(
    icon: ImageVector,
    contentDescription: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true
) {
    GameIconPillButton(onClick = onClick, modifier = modifier, enabled = enabled) {
        Icon(icon, contentDescription = contentDescription, modifier = Modifier.size(20.dp))
    }
}

@Composable
fun SculptedGameEmblem(modifier: Modifier = Modifier, size: Dp = 52.dp) {
    val colors = MaterialTheme.colorScheme
    Surface(
        modifier = modifier.size(size),
        shape = RoundedCornerShape(size * 0.32f),
        color = colors.primaryContainer,
        border = BorderStroke(1.dp, colors.onPrimaryContainer.copy(alpha = 0.14f)),
        shadowElevation = 3.dp
    ) {
        Canvas(Modifier.fillMaxSize()) {
            drawRect(
                Brush.verticalGradient(listOf(colors.primaryContainer, colors.primaryContainer.darken(0.1f)))
            )
            drawRect(Brush.verticalGradient(listOf(Color.White.copy(alpha = 0.2f), Color.Transparent)))
            val edge = this.size.minDimension
            val inset = edge * 0.23f
            val grid = edge - inset * 2f
            val cell = grid / 3f
            val ink = colors.onPrimaryContainer
            val lineWidth = (edge * 0.028f).coerceAtLeast(1f)
            drawRoundRect(
                color = ink,
                topLeft = Offset(inset, inset),
                size = Size(grid, grid),
                cornerRadius = CornerRadius(edge * 0.05f),
                style = Stroke(lineWidth)
            )
            for (index in 1..2) {
                val position = inset + cell * index
                drawLine(ink, Offset(position, inset), Offset(position, inset + grid), lineWidth, StrokeCap.Round)
                drawLine(ink, Offset(inset, position), Offset(inset + grid, position), lineWidth, StrokeCap.Round)
            }
            listOf(0 to 0, 2 to 1, 1 to 2).forEachIndexed { index, (column, row) ->
                drawRoundRect(
                    color = if (index == 1) colors.primary else ink,
                    topLeft = Offset(inset + cell * (column + 0.28f), inset + cell * (row + 0.28f)),
                    size = Size(cell * 0.44f, cell * 0.44f),
                    cornerRadius = CornerRadius(edge * 0.02f)
                )
            }
        }
    }
}

@Composable
fun DifficultyStars(
    difficulty: GameDifficulty,
    modifier: Modifier = Modifier,
    activeColor: Color = MaterialTheme.colorScheme.primary,
    inactiveColor: Color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.28f),
    starSize: Dp = 12.dp
) {
    val active = when (difficulty) {
        GameDifficulty.Simple, GameDifficulty.Easy -> 1
        GameDifficulty.Moderate -> 2
        GameDifficulty.Hard -> 3
        GameDifficulty.Challenge -> 4
        GameDifficulty.Custom, GameDifficulty.Unspecified -> 0
    }
    val label = stringResource(difficulty.resName)
    Row(
        modifier = modifier.semantics(mergeDescendants = true) { contentDescription = label },
        horizontalArrangement = Arrangement.spacedBy(2.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        repeat(4) { index ->
            Icon(
                imageVector = Icons.Rounded.Star,
                contentDescription = null,
                tint = if (index < active) activeColor else inactiveColor,
                modifier = Modifier.size(starSize)
            )
        }
    }
}

@Composable
fun GameProgressBar(
    progress: Float,
    modifier: Modifier = Modifier,
    trackColor: Color = MaterialTheme.colorScheme.surfaceContainerHighest,
    fillColor: Color = MaterialTheme.colorScheme.primary,
    height: Dp = 6.dp
) {
    val target = if (progress.isFinite()) progress.coerceIn(0f, 1f) else 0f
    val animated by animateFloatAsState(
        targetValue = target,
        animationSpec = tween(450, easing = FastOutSlowInEasing),
        label = "Board completion"
    )
    val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
    Canvas(
        modifier = modifier.fillMaxWidth().height(height).clip(CircleShape).progressSemantics(target)
    ) {
        drawRoundRect(trackColor, cornerRadius = CornerRadius(size.height / 2f))
        val width = size.width * animated
        if (width > 0f) {
            val origin = Offset(if (rtl) size.width - width else 0f, 0f)
            val fillSize = Size(width, size.height)
            val corner = CornerRadius(minOf(width, size.height) / 2f)
            drawRoundRect(fillColor, origin, fillSize, corner)
            drawRoundRect(
                brush = Brush.verticalGradient(listOf(Color.White.copy(alpha = 0.22f), Color.Transparent)),
                topLeft = origin,
                size = fillSize,
                cornerRadius = corner
            )
        }
    }
}

fun calculateBoardCompletion(boardString: String): Float =
    if (boardString.isEmpty()) 0f else boardString.count { it != '0' }.toFloat() / boardString.length

fun calculateBoardCompletion(board: List<List<Cell>>): Float {
    val total = board.sumOf { it.size }
    return if (total == 0) 0f else board.sumOf { row -> row.count { it.value != 0 } }.toFloat() / total
}

/** Drawn behind content and clipped by the containing Surface's shape. */
private fun Modifier.topSheen(strength: Float): Modifier = drawWithCache {
    val sheen = Brush.verticalGradient(
        colors = listOf(Color.White.copy(alpha = strength), Color.Transparent),
        endY = (size.height * 0.7f).coerceAtLeast(1f)
    )
    onDrawBehind {
        drawRect(sheen)
        val inset = minOf(18.dp.toPx(), size.width / 4f)
        drawLine(
            color = Color.White.copy(alpha = (strength * 1.6f).coerceAtMost(1f)),
            start = Offset(inset, 0.5.dp.toPx()),
            end = Offset(size.width - inset, 0.5.dp.toPx()),
            strokeWidth = 1.dp.toPx(),
            cap = StrokeCap.Round
        )
    }
}
