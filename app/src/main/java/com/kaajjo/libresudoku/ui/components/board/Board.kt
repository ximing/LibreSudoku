package com.kaajjo.libresudoku.ui.components.board

import android.graphics.Paint
import android.graphics.Typeface
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kaajjo.libresudoku.LocalBoardColors
import com.kaajjo.libresudoku.core.Cell
import com.kaajjo.libresudoku.core.Note
import com.kaajjo.libresudoku.core.qqwing.Cage
import com.kaajjo.libresudoku.core.qqwing.GameType
import com.kaajjo.libresudoku.core.utils.SudokuParser
import com.kaajjo.libresudoku.ui.theme.BoardColors
import com.kaajjo.libresudoku.ui.theme.LibreSudokuTheme
import com.kaajjo.libresudoku.ui.theme.SudokuBoardColors
import com.kaajjo.libresudoku.ui.theme.SudokuBoardColorsImpl
import com.kaajjo.libresudoku.ui.util.LightDarkPreview
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.sqrt

/**
 * Sudoku board
 *
 * @param board sudoku game
 * @param size sudoku game size (always []
 * @param notes a list of [Note] for sudoku game
 * @param mainTextSize main numbers text size (used when [autoFontSize] is set to false
 * @param autoFontSize adjust numbers font size according to cell size. Enabling this will override [mainTextSize]
 * @param noteTextSize note number text size
 * @param selectedCell currently selected [Cell]
 * @param onClick returns [Cell] that was clicked
 * @param onLongClick returns [Cell] that was long clicked
 * @param identicalNumbersHighlight highlight cells with the same value as selected cell
 * @param errorsHighlight whether to highlight mistakes
 * @param positionLines whether to highlight row and column of currently selected [Cell]
 * @param enabled
 * @param questions  if enabled, "?" will be shown instead of number in cells (used instead of blur modifier on android < 12)
 * @param renderNotes whether to show notes at all
 * @param cellsToHighlight list of [Cell] to highlight
 * @param notesToHighlight list of [Note] to highlight
 * @param zoomable whether to allow zoom and pan the board
 * @param boardColors colors of the board (see [BoardColors])
 * @param crossHighlight highlight some boxes on the board
 * @param cages a list of [Cage] for killer sudoku
 * @param popCell placed digit to scale around its cell center
 * @param popScale current placement animation scale
 * @param shakeCell erroneous cell to shake horizontally
 * @param shakeOffsetPx current error animation translation in pixels
 * @param waveCells completed-unit coordinates and their current shimmer intensity
 */
@Composable
fun Board(
    modifier: Modifier = Modifier,
    board: List<List<Cell>>,
    size: Int = board.size,
    notes: List<Note>? = null,
    mainTextSize: TextUnit = when (size) {
        6 -> 32.sp
        9 -> 26.sp
        12 -> 24.sp
        else -> 14.sp
    },
    autoFontSize: Boolean = false,
    noteTextSize: TextUnit = when (size) {
        6 -> 18.sp
        9 -> 12.sp
        12 -> 7.sp
        else -> 14.sp
    },
    selectedCell: Cell,
    onClick: (Cell) -> Unit,
    onLongClick: (Cell) -> Unit = { },
    identicalNumbersHighlight: Boolean = true,
    errorsHighlight: Boolean = true,
    positionLines: Boolean = true,
    enabled: Boolean = true,
    questions: Boolean = false,
    renderNotes: Boolean = true,
    cellsToHighlight: List<Cell>? = null,
    notesToHighlight: List<Note> = emptyList(),
    zoomable: Boolean = false,
    boardColors: SudokuBoardColors = LocalBoardColors.current,
    crossHighlight: Boolean = false,
    cages: List<Cage> = emptyList(),
    popCell: Pair<Int, Int>? = null,
    popScale: Float = 1f,
    shakeCell: Pair<Int, Int>? = null,
    shakeOffsetPx: Float = 0f,
    waveCells: Map<Pair<Int, Int>, Float> = emptyMap()
) {
    val darkBoard = MaterialTheme.colorScheme.background.luminance() < 0.2f
    val waveColor = MaterialTheme.colorScheme.primary
    Surface(
        modifier = modifier.fillMaxWidth().aspectRatio(1f),
        shape = RoundedCornerShape(18.dp),
        color = if (darkBoard) MaterialTheme.colorScheme.surfaceContainerLow else MaterialTheme.colorScheme.surfaceContainerLowest,
        shadowElevation = 6.dp
    ) {
        BoxWithConstraints(Modifier.fillMaxSize().padding(6.dp)) {
            val maxWidth = minOf(constraints.maxWidth, constraints.maxHeight).toFloat()
            val cellSize = remember(size, maxWidth) { maxWidth / size.toFloat() }
            val cellSizeDivWidth = remember(size, maxWidth) { cellSize / ceil(sqrt(size.toFloat())) }

            val errorColor = boardColors.errorColor
            val foregroundColor = boardColors.foregroundColor
            val thickLineColor = boardColors.thickLineColor
            val thinLineColor = boardColors.thinLineColor
            // locked numbers
            val altForegroundColor = boardColors.altForegroundColor
            val notesColor = boardColors.notesColor

            // highlight (cells)
            val highlightColor = boardColors.highlightColor

            val vertThick by remember(size) { mutableIntStateOf(floor(sqrt(size.toFloat())).toInt()) }
            val horThick by remember(size) { mutableIntStateOf(ceil(sqrt(size.toFloat())).toInt()) }

            val density = LocalDensity.current
            val fontSizePx = remember(size, maxWidth, autoFontSize, mainTextSize, density) {
                with(density) { if (autoFontSize) cellSize * 0.9f else mainTextSize.toPx() }
            }
            val noteSizePx = remember(size, maxWidth, autoFontSize, noteTextSize, density) {
                with(density) { if (autoFontSize) cellSizeDivWidth * 0.8f else noteTextSize.toPx() }
            }
            val killerSumSizePx = remember(size, maxWidth, noteSizePx) { noteSizePx * 1.1f }
            val thinLineWidth = with(density) { 0.8.dp.toPx() }
            val thickLineWidth = with(density) { 2.2.dp.toPx() }
            val cornerRadiusPx = with(density) { 12.dp.toPx() }
            val focusInset = with(density) { 2.dp.toPx() }
            val killerSumBounds = remember { android.graphics.Rect() }

            // Recreate paints when dimensions or theme colors change, including live Monet updates.
            val textPaint = remember(fontSizePx, foregroundColor) {
                Paint(Paint.ANTI_ALIAS_FLAG).apply {
                    color = foregroundColor.toArgb()
                    textSize = fontSizePx
                    typeface = Typeface.create(Typeface.DEFAULT, Typeface.NORMAL)
                    fontFeatureSettings = "tnum"
                }
            }
            val errorTextPaint = remember(fontSizePx, errorColor) {
                Paint(textPaint).apply { color = errorColor.toArgb() }
            }
            val lockedTextPaint = remember(fontSizePx, altForegroundColor) {
                Paint(textPaint).apply {
                    color = altForegroundColor.toArgb()
                    typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
                }
            }
            val notePaint = remember(noteSizePx, notesColor) {
                Paint(Paint.ANTI_ALIAS_FLAG).apply {
                    color = notesColor.toArgb()
                    textSize = noteSizePx
                    fontFeatureSettings = "tnum"
                }
            }
            val noteHighlightPaint = remember(highlightColor) {
                Paint(Paint.ANTI_ALIAS_FLAG).apply {
                    color = highlightColor.copy(alpha = 0.3f).toArgb()
                }
            }
            val killerSumPaint = remember(killerSumSizePx, notesColor) {
                Paint(notePaint).apply { textSize = killerSumSizePx }
            }

            var zoom by remember(enabled, size, maxWidth) { mutableFloatStateOf(1f) }
            var offset by remember(enabled, size, maxWidth) { mutableStateOf(Offset.Zero) }

            val boardModifier = Modifier
                .fillMaxSize()
                .pointerInput(enabled, board, cellSize) {
                    detectTapGestures(
                        onTap = {
                            val totalOffset = it / zoom + offset
                            val row =
                                floor((totalOffset.y) / cellSize)
                                    .toInt()
                                    .coerceIn(board.indices)
                            val column =
                                floor((totalOffset.x) / cellSize)
                                    .toInt()
                                    .coerceIn(board.indices)
                            onClick(board[row][column])
                        },
                        onLongPress = {
                            if (enabled) {
                                val totalOffset = it / zoom + offset
                                val row = floor((totalOffset.y) / cellSize).toInt().coerceIn(board.indices)
                                val column = floor((totalOffset.x) / cellSize).toInt().coerceIn(board.indices)
                                onLongClick(board[row][column])
                            }
                        }
                    )
                }

            val zoomModifier = Modifier
                .pointerInput(enabled, maxWidth) {
                    detectTransformGestures(
                        onGesture = { gestureCentroid, gesturePan, gestureZoom, _ ->
                            if (enabled) {
                                val oldScale = zoom
                                val newScale = (zoom * gestureZoom).coerceIn(1f..3f)

                                offset = (offset + gestureCentroid / oldScale) -
                                        (gestureCentroid / newScale + gesturePan / oldScale)

                                zoom = newScale
                                if (offset.x < 0) {
                                    offset = Offset(0f, offset.y)
                                } else if (maxWidth - offset.x < maxWidth / zoom) {
                                    offset = offset.copy(x = maxWidth - maxWidth / zoom)
                                }
                                if (offset.y < 0) {
                                    offset = Offset(offset.x, 0f)
                                } else if (maxWidth - offset.y < maxWidth / zoom) {
                                    offset = offset.copy(y = maxWidth - maxWidth / zoom)
                                }
                            }
                        }
                    )
                }
                .graphicsLayer {
                    translationX = -offset.x * zoom
                    translationY = -offset.y * zoom
                    scaleX = zoom
                    scaleY = zoom
                    TransformOrigin(0f, 0f).also { transformOrigin = it }
                }
            Canvas(
                modifier = if (zoomable) boardModifier.then(zoomModifier) else boardModifier
            ) {
                val cornerRadius = CornerRadius(cornerRadiusPx, cornerRadiusPx)

                // The ceramic checkerboard stays separate from the user's cross-box aid.
                if (!crossHighlight) {
                    drawAlternatingBoxes(
                        gameSize = size,
                        sectionWidth = getSectionWidthForSize(size),
                        sectionHeight = getSectionHeightForSize(size),
                        cellSize = cellSize,
                        color = highlightColor.copy(alpha = if (darkBoard) 0.055f else 0.04f),
                        cornerRadius = cornerRadius
                    )
                }
                // Background layers run from broad context to the focused cell.
                if (crossHighlight && size != 6) {
                    drawCrossSelection(
                        gameSize = size,
                        sectionWidth = getSectionWidthForSize(size),
                        sectionHeight = getSectionHeightForSize(size),
                        color = highlightColor.copy(alpha = 0.08f),
                        cellSize = cellSize
                    )
                }
                if (selectedCell.row in 0 until size && selectedCell.col in 0 until size && positionLines) {
                    drawPositionLines(
                        row = selectedCell.row,
                        col = selectedCell.col,
                        gameSize = size,
                        color = highlightColor.copy(alpha = 0.08f),
                        cellSize = cellSize,
                        lineLength = maxWidth,
                        cornerRadius = cornerRadius
                    )
                }
                if (identicalNumbersHighlight) {
                    for (i in 0 until size) {
                        for (j in 0 until size) {
                            if (board[i][j].value == selectedCell.value && board[i][j].value != 0) {
                                drawRoundCell(
                                    row = board[i][j].row,
                                    col = board[i][j].col,
                                    gameSize = size,
                                    rect = Rect(
                                        offset = Offset(
                                            x = board[i][j].col * cellSize,
                                            y = board[i][j].row * cellSize
                                        ),
                                        size = Size(cellSize, cellSize)
                                    ),
                                    color = highlightColor.copy(alpha = 0.22f),
                                    cornerRadius = cornerRadius
                                )
                            }
                        }
                    }
                }
                cellsToHighlight?.forEach {
                    drawRoundCell(
                        row = it.row,
                        col = it.col,
                        gameSize = size,
                        color = highlightColor.copy(alpha = 0.3f),
                        rect = Rect(
                            Offset(
                                x = it.col * cellSize,
                                y = it.row * cellSize
                            ),
                            size = Size(cellSize, cellSize)
                        ),
                        cornerRadius = cornerRadius
                    )
                }

                if (errorsHighlight) {
                    board.flatten().filter { it.error && it.value != 0 }.forEach { cell ->
                        drawRoundCell(
                            row = cell.row,
                            col = cell.col,
                            gameSize = size,
                            rect = Rect(
                                Offset(cell.col * cellSize + if (shakeCell == (cell.row to cell.col)) shakeOffsetPx else 0f, cell.row * cellSize),
                                Size(cellSize, cellSize)
                            ),
                            color = errorColor.copy(alpha = 0.14f),
                            cornerRadius = cornerRadius
                        )
                    }
                }
                if (selectedCell.row in 0 until size && selectedCell.col in 0 until size) {
                    drawRoundCell(
                        row = selectedCell.row,
                        col = selectedCell.col,
                        gameSize = size,
                        rect = Rect(Offset(selectedCell.col * cellSize, selectedCell.row * cellSize), Size(cellSize, cellSize)),
                        color = highlightColor.copy(alpha = 0.28f),
                        cornerRadius = cornerRadius
                    )
                }

                waveCells.forEach { (position, intensity) ->
                    if (position.first in 0 until size && position.second in 0 until size && intensity > 0f) {
                        drawCompletionShimmer(position, cellSize, waveColor, intensity.coerceIn(0f, 1f), cornerRadius, size)
                    }
                }

                drawBoardFrame(
                    thickLineColor = thickLineColor,
                    thickLineWidth = thickLineWidth,
                    maxWidth = maxWidth,
                    cornerRadius = cornerRadius
                )

                // horizontal line
                for (i in 1 until size) {
                    val isThickLine = i % horThick == 0
                    drawLine(
                        color = if (isThickLine) thickLineColor else thinLineColor,
                        start = Offset(cellSize * i.toFloat(), 0f),
                        end = Offset(cellSize * i.toFloat(), maxWidth),
                        strokeWidth = if (isThickLine) thickLineWidth else thinLineWidth
                    )
                }
                // vertical line
                for (i in 1 until size) {
                    val isThickLine = i % vertThick == 0
                    if (maxWidth >= cellSize * i) {
                        drawLine(
                            color = if (isThickLine) thickLineColor else thinLineColor,
                            start = Offset(0f, cellSize * i.toFloat()),
                            end = Offset(maxWidth, cellSize * i.toFloat()),
                            strokeWidth = if (isThickLine) thickLineWidth else thinLineWidth
                        )
                    }
                }

                if (selectedCell.row in 0 until size && selectedCell.col in 0 until size) {
                    drawRoundRect(
                        color = highlightColor,
                        topLeft = Offset(selectedCell.col * cellSize + focusInset, selectedCell.row * cellSize + focusInset),
                        size = Size(cellSize - focusInset * 2, cellSize - focusInset * 2),
                        cornerRadius = CornerRadius(cornerRadiusPx / 2, cornerRadiusPx / 2),
                        style = Stroke(width = focusInset)
                    )
                }

                drawNumbers(
                    size = size,
                    board = board,
                    highlightErrors = errorsHighlight,
                    errorTextPaint = errorTextPaint,
                    lockedTextPaint = lockedTextPaint,
                    textPaint = textPaint,
                    questions = questions,
                    cellSize = cellSize,
                    popCell = popCell,
                    popScale = popScale,
                    shakeCell = shakeCell,
                    shakeOffsetPx = shakeOffsetPx
                )

                if (!notes.isNullOrEmpty() && !questions && renderNotes) {
                    drawNotes(
                        size = size,
                        paint = notePaint,
                        highlightPaint = noteHighlightPaint,
                        notes = notes,
                        notesToHighlight = notesToHighlight,
                        cellSize = cellSize,
                        cellSizeDivWidth = cellSizeDivWidth,
                        killerSumBounds = killerSumBounds
                    )
                }

                if (cages.isNotEmpty()) {
                    cages.forEach { cage ->
                        val textToDraw = if (questions) "?" else cage.sum.toString()
                        killerSumPaint.getTextBounds(textToDraw, 0, textToDraw.length, killerSumBounds)
                        val cellWithSum = cage.cells.first()
                        drawIntoCanvas { canvas ->
                            canvas.nativeCanvas.drawText(
                                textToDraw,
                                cellWithSum.col * cellSize + (cellSize * 0.05f),
                                cellWithSum.row * cellSize + killerSumBounds.height() + (cellSize * 0.05f),
                                killerSumPaint
                            )
                        }

                        drawKillerCage(
                            cage = cage,
                            cellWithSum = cellWithSum,
                            cellSize = cellSize,
                            strokeWidth = thickLineWidth,
                            color = thinLineColor,
                            cornerTextPadding = Offset(
                                killerSumBounds.width().toFloat(),
                                killerSumBounds.height().toFloat()
                            )
                        )
                    }
                }
            }
        }
    }
}


@LightDarkPreview
@Composable
private fun BoardPreviewLight() {
    LibreSudokuTheme {
        Surface {
            val sudokuParser = SudokuParser()
            val board by remember {
                mutableStateOf(
                    sudokuParser.parseBoard(
                        board = "....1........4.............7...........9........68...............5...............",
                        gameType = GameType.Default9x9,
                        emptySeparator = '.'
                    ).toList()
                )
            }
            val notes = listOf(Note(2, 3, 1), Note(2, 3, 5))
            Board(
                board = board,
                notes = notes,
                selectedCell = Cell(-1, -1),
                onClick = { },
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
