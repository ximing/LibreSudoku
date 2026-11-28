package com.kaajjo.libresudoku.ui.components.board

import android.graphics.Paint
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.unit.dp
import com.kaajjo.libresudoku.core.Cell
import com.kaajjo.libresudoku.core.Note
import kotlin.math.floor
import kotlin.math.sqrt

fun DrawScope.drawRoundCell(
    row: Int,
    col: Int,
    gameSize: Int,
    rect: Rect,
    color: Color,
    cornerRadius: CornerRadius = CornerRadius.Zero
) {
    val path = Path().apply {
        addRoundRect(
            roundRectForCell(
                row = row,
                col = col,
                gameSize = gameSize,
                rect = rect,
                cornerRadius = cornerRadius
            )
        )
    }
    drawPath(
        path = path,
        color = color
    )
}

fun DrawScope.drawNotes(
    size: Int,
    paint: Paint,
    highlightPaint: Paint,
    notes: List<Note>,
    notesToHighlight: List<Note>,
    cellSize: Float,
    cellSizeDivWidth: Float,
    killerSumBounds: android.graphics.Rect,
) {
    val noteBounds = android.graphics.Rect()

    paint.getTextBounds("1", 0, 1, noteBounds)
    val cellDivHeight = (cellSize - killerSumBounds.height() * 1.5f) / floor(sqrt(size.toFloat()))

    drawIntoCanvas { canvas ->
        notes.forEach { note ->
            val textToDraw = note.value.toString(16).uppercase()
            val noteTextMeasure = paint.measureText(textToDraw)

            val noteCol = getNoteColumnNumber(note.value, size)
            val noteRow = getNoteRowNumber(note.value, size)



            val horizontalPadding =
                if (noteRow == 0) noteTextMeasure / 3f
                else if (noteRow == 1) 0f
                else if (noteRow == 2 && note.value > 9) 0f
                else -(noteTextMeasure / 3f)


            if (notesToHighlight.contains(note)) {
                canvas.nativeCanvas.drawCircle(
                    note.col * cellSize + cellSizeDivWidth / 2f + (cellSizeDivWidth * noteRow) + horizontalPadding,
                    note.row * cellSize + noteBounds.height() * 1.5f + killerSumBounds.height() + (cellDivHeight * noteCol) - (noteBounds.height() * 0.5f),
                    noteTextMeasure * 1.1f,
                    highlightPaint
                )
            }

            canvas.nativeCanvas.drawText(
                textToDraw,
                note.col * cellSize + cellSizeDivWidth / 2f + (cellSizeDivWidth * noteRow) - noteTextMeasure / 2f + horizontalPadding,
                note.row * cellSize + noteBounds.height() * 1.5f + killerSumBounds.height() + (cellDivHeight * noteCol),
                paint
            )
        }
    }
}

fun DrawScope.drawNumbers(
    size: Int,
    board: List<List<Cell>>,
    highlightErrors: Boolean,
    errorTextPaint: Paint,
    lockedTextPaint: Paint,
    textPaint: Paint,
    questions: Boolean,
    cellSize: Float,
    popCell: Pair<Int, Int>? = null,
    popScale: Float = 1f,
    shakeCell: Pair<Int, Int>? = null,
    shakeOffsetPx: Float = 0f
) {
    drawIntoCanvas { canvas ->
        for (i in 0 until size) {
            for (j in 0 until size) {
                if (board[i][j].value != 0) {
                    val paint = when {
                        board[i][j].error && highlightErrors -> errorTextPaint
                        board[i][j].locked -> lockedTextPaint
                        else -> textPaint
                    }

                    val textToDraw =
                        if (questions) "?" else board[i][j].value.toString(16).uppercase()
                    val textBounds = android.graphics.Rect()
                    paint.getTextBounds(textToDraw, 0, textToDraw.length, textBounds)
                    val textWidth = paint.measureText(textToDraw)

                    val native = canvas.nativeCanvas
                    val checkpoint = native.save()
                    if (shakeCell == (i to j)) native.translate(shakeOffsetPx, 0f)
                    if (popCell == (i to j)) {
                        native.scale(popScale, popScale, (j + 0.5f) * cellSize, (i + 0.5f) * cellSize)
                    }
                    native.drawText(
                        textToDraw,
                        board[i][j].col * cellSize + (cellSize - textWidth) / 2f,
                        board[i][j].row * cellSize + (cellSize + textBounds.height()) / 2f,
                        paint
                    )
                    native.restoreToCount(checkpoint)
                }
            }
        }
    }
}

fun DrawScope.drawBoardFrame(
    thickLineColor: Color,
    thickLineWidth: Float,
    maxWidth: Float,
    cornerRadius: CornerRadius
) {
    drawRoundRect(
        color = thickLineColor,
        topLeft = Offset(thickLineWidth / 2, thickLineWidth / 2),
        size = Size(maxWidth - thickLineWidth, maxWidth - thickLineWidth),
        cornerRadius = cornerRadius,
        style = Stroke(width = thickLineWidth)
    )
}

fun roundRectForCell(
    row: Int,
    col: Int,
    gameSize: Int,
    rect: Rect,
    cornerRadius: CornerRadius
): RoundRect {
    val topLeft = if (row == 0 && col == 0) cornerRadius else CornerRadius.Zero
    val topRight = if (row == 0 && col == gameSize - 1) cornerRadius else CornerRadius.Zero
    val bottomLeft = if (row == gameSize - 1 && col == 0) cornerRadius else CornerRadius.Zero
    val bottomRight =
        if (row == gameSize - 1 && col == gameSize - 1) cornerRadius else CornerRadius.Zero

    return RoundRect(
        rect = rect,
        topLeft = topLeft,
        topRight = topRight,
        bottomLeft = bottomLeft,
        bottomRight = bottomRight
    )
}

fun DrawScope.drawCrossSelection(
    gameSize: Int,
    sectionHeight: Int,
    sectionWidth: Int,
    color: Color,
    cellSize: Float
) {
    for (i in 0 until gameSize / sectionWidth) {
        for (j in 0 until gameSize / sectionHeight) {
            if ((i % 2 == 0 && j % 2 != 0) || (i % 2 != 0 && j % 2 == 0)) {
                drawRect(
                    color = color,
                    topLeft = Offset(
                        x = i * sectionWidth * cellSize,
                        y = j * sectionHeight * cellSize
                    ),
                    size = Size(cellSize * sectionWidth, cellSize * sectionHeight)
                )
            }
        }
    }
}

/** Checkerboard the actual sub-box dimensions, including rectangular 6×6 and 12×12 boxes. */
fun DrawScope.drawAlternatingBoxes(
    gameSize: Int,
    sectionWidth: Int,
    sectionHeight: Int,
    cellSize: Float,
    color: Color,
    cornerRadius: CornerRadius
) {
    val edge = gameSize * cellSize
    val outline = Path().apply {
        addRoundRect(RoundRect(Rect(Offset.Zero, Size(edge, edge)), cornerRadius))
    }
    clipPath(outline) {
        for (boxRow in 0 until gameSize / sectionHeight) {
            for (boxCol in 0 until gameSize / sectionWidth) {
                if ((boxRow + boxCol) % 2 == 1) {
                    drawRect(
                        color = color,
                        topLeft = Offset(boxCol * sectionWidth * cellSize, boxRow * sectionHeight * cellSize),
                        size = Size(sectionWidth * cellSize, sectionHeight * cellSize)
                    )
                }
            }
        }
    }
}

/** Radiance sits below grid strokes and glyphs so the completion wave never obscures digits. */
fun DrawScope.drawCompletionShimmer(
    position: Pair<Int, Int>,
    cellSize: Float,
    color: Color,
    intensity: Float,
    cornerRadius: CornerRadius,
    gameSize: Int
) {
    val (row, col) = position
    val origin = Offset(col * cellSize, row * cellSize)
    val rect = Rect(origin, Size(cellSize, cellSize))
    val outline = Path().apply {
        addRoundRect(roundRectForCell(row, col, gameSize, rect, cornerRadius))
    }
    clipPath(outline) {
        drawRect(
            brush = Brush.radialGradient(
                listOf(color.copy(alpha = intensity * 0.34f), color.copy(alpha = intensity * 0.08f)),
                center = rect.center,
                radius = cellSize * 0.75f
            ),
            topLeft = origin,
            size = rect.size
        )
        val inset = 2.dp.toPx()
        drawRoundRect(
            color = color.copy(alpha = intensity * 0.55f),
            topLeft = origin + Offset(inset, inset),
            size = Size(cellSize - inset * 2, cellSize - inset * 2),
            cornerRadius = CornerRadius(4.dp.toPx()),
            style = Stroke(0.8.dp.toPx())
        )
    }
}
