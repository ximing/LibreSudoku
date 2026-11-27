package com.kaajjo.libresudoku.ui.components.board

import android.graphics.Paint
import android.graphics.Typeface
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kaajjo.libresudoku.LocalBoardColors
import com.kaajjo.libresudoku.core.Cell
import com.kaajjo.libresudoku.ui.theme.BoardColors
import com.kaajjo.libresudoku.ui.theme.LibreSudokuTheme
import com.kaajjo.libresudoku.ui.theme.SudokuBoardColors
import com.kaajjo.libresudoku.ui.theme.SudokuBoardColorsImpl
import com.kaajjo.libresudoku.ui.util.LightDarkPreview
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.sqrt

@Composable
fun BoardPreview(
    modifier: Modifier = Modifier,
    size: Int = 9,
    boardString: String? = null,
    board: List<List<Cell>>? = null,
    mainTextSize: TextUnit = when (size) {
        6 -> 16.sp
        9 -> 11.sp
        12 -> 9.sp
        else -> 22.sp
    },
    boardColors: SudokuBoardColors = LocalBoardColors.current
) {
    val foregroundColor = boardColors.altForegroundColor
    val thickLineColor = boardColors.thickLineColor
    val thinLineColor = boardColors.thinLineColor
    val fontSizePx = with(LocalDensity.current) { mainTextSize.toPx() }
    val textPaint = remember(foregroundColor, fontSizePx, size) {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = foregroundColor.toArgb()
            textSize = fontSizePx
            textAlign = Paint.Align.CENTER
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
            fontFeatureSettings = "tnum"
        }
    }
    val boxRows = floor(sqrt(size.toFloat())).toInt().coerceAtLeast(1)
    val boxColumns = ceil(sqrt(size.toFloat())).toInt().coerceAtLeast(1)

    Canvas(
        modifier = modifier
            .fillMaxWidth()
            .aspectRatio(1f)
            .padding(4.dp)
            .clip(RoundedCornerShape(8.dp))
            .background(MaterialTheme.colorScheme.surfaceContainerLowest)
    ) {
        // Derive geometry from the current canvas so resizing never retains stale cells.
        val boardWidth = this.size.minDimension
        val cellSize = boardWidth / size
        val thickLineWidth = 1.4.dp.toPx()
        val thinLineWidth = 0.6.dp.toPx()

        for (index in 1 until size) {
            val isBoxColumn = index % boxColumns == 0
            drawLine(
                color = if (isBoxColumn) thickLineColor else thinLineColor,
                start = Offset(cellSize * index, 0f),
                end = Offset(cellSize * index, boardWidth),
                strokeWidth = if (isBoxColumn) thickLineWidth else thinLineWidth
            )
            val isBoxRow = index % boxRows == 0
            drawLine(
                color = if (isBoxRow) thickLineColor else thinLineColor,
                start = Offset(0f, cellSize * index),
                end = Offset(boardWidth, cellSize * index),
                strokeWidth = if (isBoxRow) thickLineWidth else thinLineWidth
            )
        }

        // Inset the stroke so the entire outline remains inside the rounded canvas.
        val borderInset = thickLineWidth / 2f
        val cornerRadius = 8.dp.toPx() - borderInset
        drawRoundRect(
            color = thickLineColor,
            topLeft = Offset(borderInset, borderInset),
            size = Size(boardWidth - thickLineWidth, boardWidth - thickLineWidth),
            cornerRadius = CornerRadius(cornerRadius, cornerRadius),
            style = Stroke(width = thickLineWidth)
        )

        val metrics = textPaint.fontMetrics
        val baselineOffset = -(metrics.ascent + metrics.descent) / 2f
        drawIntoCanvas { canvas ->
            for (row in 0 until size) {
                for (column in 0 until size) {
                    val cell = board?.getOrNull(row)?.getOrNull(column)
                    val digit = when {
                        board != null -> cell?.value?.takeIf { it != 0 }?.toString()
                        boardString != null && boardString.length == size * size ->
                            boardString[row * size + column].takeIf { it != '0' }
                                ?.uppercase()
                        else -> null
                    }
                    if (digit != null) {
                        canvas.nativeCanvas.drawText(
                            digit,
                            ((cell?.col ?: column) + 0.5f) * cellSize,
                            ((cell?.row ?: row) + 0.5f) * cellSize + baselineOffset,
                            textPaint
                        )
                    }
                }
            }
        }
    }
}

@LightDarkPreview
@Composable
private fun BoardPreviewPreview() {
    LibreSudokuTheme {
        Surface {
            BoardPreview(
                boardString = "530070000600195000098000060800060003400803001700020006060000280000419005000080079",
                boardColors = SudokuBoardColorsImpl(
                    foregroundColor = BoardColors.foregroundColor,
                    notesColor = BoardColors.notesColor,
                    altForegroundColor = BoardColors.altForegroundColor,
                    errorColor = BoardColors.errorColor,
                    highlightColor = BoardColors.highlightColor,
                    thickLineColor = BoardColors.thickLineColor,
                    thinLineColor = BoardColors.thinLineColor
                )
            )
        }
    }
}
