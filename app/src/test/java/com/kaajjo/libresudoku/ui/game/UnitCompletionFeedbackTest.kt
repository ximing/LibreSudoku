package com.kaajjo.libresudoku.ui.game

import com.kaajjo.libresudoku.core.Cell
import com.kaajjo.libresudoku.core.qqwing.GameType
import org.junit.Assert.*
import org.junit.Test

class UnitCompletionFeedbackTest {
    private val types = GameType.entries.filter { it != GameType.Unspecified }
    private fun solved(type: GameType) = List(type.size) { r ->
        List(type.size) { c -> Cell(r, c, (r * type.sectionWidth + r / type.sectionHeight + c) % type.size + 1) }
    }
    private fun cleared(board: List<List<Cell>>, vararg cells: Pair<Int, Int>) = board.map { row ->
        row.map { if ((it.row to it.col) in cells) it.copy(value = 0) else it.copy() }
    }

    @Test fun rowCompletionUsesEverySupportedGeometry() {
        types.forEach { type ->
            val full = solved(type)
            val current = cleared(full, 1 to 0, 1 to 1)
            val previous = cleared(current, 0 to 0)
            assertEquals(type.name, (0 until type.size).map { 0 to it }.toSet(), newlyCompletedUnitCells(previous, current, type, 0, 0).toSet())
        }
    }
    @Test fun columnCompletionUsesEverySupportedGeometry() {
        types.forEach { type ->
            val current = cleared(solved(type), 0 to 1, 1 to 1)
            assertEquals(type.name, (0 until type.size).map { it to 0 }.toSet(), newlyCompletedUnitCells(cleared(current, 0 to 0), current, type, 0, 0).toSet())
        }
    }
    @Test fun rectangularBoxCompletionUsesActualDimensions() {
        types.forEach { type ->
            val current = cleared(solved(type), 0 to type.sectionWidth, type.sectionHeight to 0)
            val box = (0 until type.sectionHeight).flatMap { r -> (0 until type.sectionWidth).map { c -> r to c } }
            assertEquals(type.name, box.toSet(), newlyCompletedUnitCells(cleared(current, 0 to 0), current, type, 0, 0).toSet())
        }
    }
    @Test fun overlappingUnitsAreDeduplicated() {
        types.forEach { type ->
            val full = solved(type)
            val result = newlyCompletedUnitCells(cleared(full, 0 to 0), full, type, 0, 0)
            assertEquals(result.size, result.toSet().size)
            assertEquals(type.size * 3 - type.sectionHeight - type.sectionWidth, result.size)
        }
    }
    @Test fun alreadyCompletedUnitsNeverReplay() {
        types.forEach { type -> assertTrue(newlyCompletedUnitCells(solved(type), solved(type), type, 0, 0).isEmpty()) }
    }
    @Test fun errorsRejectAFullUnit() {
        val type = GameType.Default9x9
        val current = cleared(solved(type), 1 to 0, 1 to 1).map { row -> row.map { if (it.row == 0) it.copy(error = true) else it } }
        assertTrue(newlyCompletedUnitCells(cleared(current, 0 to 0), current, type, 0, 0).isEmpty())
    }
    @Test fun repeatedDigitsRejectAFullUnitEvenWithCheckingDisabled() {
        val type = GameType.Default9x9
        val current = cleared(solved(type), 1 to 0, 1 to 1).map { row -> row.map { if (it.row == 0 && it.col == 1) it.copy(value = 1) else it } }
        assertTrue(newlyCompletedUnitCells(cleared(current, 0 to 0), current, type, 0, 0).isEmpty())
    }
    @Test fun outOfRangeDigitsRejectAUnit() {
        val type = GameType.Default6x6
        val current = cleared(solved(type), 1 to 0, 1 to 1).map { row -> row.map { if (it.row == 0 && it.col == 1) it.copy(value = 7) else it } }
        assertTrue(newlyCompletedUnitCells(cleared(current, 0 to 0), current, type, 0, 0).isEmpty())
    }
    @Test fun incompleteUnitsDoNotShimmer() {
        val type = GameType.Default9x9
        val current = cleared(solved(type), 0 to 1, 1 to 0, 1 to 1)
        assertTrue(newlyCompletedUnitCells(cleared(current, 0 to 0), current, type, 0, 0).isEmpty())
    }
    @Test fun bottomRightBoxesUseCorrectOrigins() {
        types.forEach { type ->
            val full = solved(type)
            val last = type.size - 1
            val result = newlyCompletedUnitCells(cleared(full, last to last), full, type, last, last)
            assertTrue(result.contains(last to last))
            assertTrue(result.contains((type.size - type.sectionHeight) to (type.size - type.sectionWidth)))
            assertTrue(result.all { (r, c) -> r == last || c == last || (r >= type.size - type.sectionHeight && c >= type.size - type.sectionWidth) })
        }
    }
    @Test fun invalidCoordinatesAndMismatchedBoardsAreIgnored() {
        val type = GameType.Default9x9
        val full = solved(type)
        assertTrue(newlyCompletedUnitCells(full, full, type, -1, 0).isEmpty())
        assertTrue(newlyCompletedUnitCells(emptyList(), full, type, 0, 0).isEmpty())
        assertTrue(newlyCompletedUnitCells(full, listOf(emptyList()), type, 0, 0).isEmpty())
    }
}
