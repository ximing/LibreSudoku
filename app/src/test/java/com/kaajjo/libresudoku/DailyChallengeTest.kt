package com.kaajjo.libresudoku

import com.kaajjo.libresudoku.core.daily.DailyChallengeGenerator
import com.kaajjo.libresudoku.core.daily.DailyChallengeStreak.calculateDailyStreak
import com.kaajjo.libresudoku.core.qqwing.ClassicGameTypes
import com.kaajjo.libresudoku.core.qqwing.GameDifficulty
import com.kaajjo.libresudoku.core.qqwing.GameType
import com.kaajjo.libresudoku.core.qqwing.NoRatedPuzzleException
import com.kaajjo.libresudoku.generation.validation.IndependentOracle
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.time.LocalDate

class DailyChallengeTest {
    private val today = LocalDate.of(2026, 11, 28)

    @Test
    fun dateSeedIsStableAndChangesAcrossDays() {
        assertEquals(527933253063149331L, DailyChallengeGenerator.seedForDate(today))
        assertEquals(
            DailyChallengeGenerator.seedForDate(today),
            DailyChallengeGenerator.seedForDate(LocalDate.parse("2026-11-28"))
        )
        assertEquals(31, (0L..30L).map { DailyChallengeGenerator.seedForDate(today.plusDays(it)) }.toSet().size)
    }

    @Test
    fun weeklyDifficultyRhythmIsStableIncludingModerateSunday() {
        val monday = LocalDate.of(2026, 11, 23)
        val expected = listOf(
            GameDifficulty.Easy, GameDifficulty.Moderate, GameDifficulty.Moderate,
            GameDifficulty.Hard, GameDifficulty.Moderate, GameDifficulty.Hard, GameDifficulty.Moderate
        )
        for (index in expected.indices) {
            assertEquals(expected[index], DailyChallengeGenerator.difficultyForDate(monday.plusDays(index.toLong())))
            assertEquals(expected[index], DailyChallengeGenerator.difficultyForDate(monday.plusDays(index + 7L)))
        }
    }

    @Test(timeout = 60_000)
    fun november28ProducesTheSameUniquePuzzleAndSolutionOnIndependentCalls() = runBlocking {
        val first = DailyChallengeGenerator.generateForDate(today)
        val second = DailyChallengeGenerator.generateForDate(today)
        assertArrayEquals(first.puzzle, second.puzzle)
        assertArrayEquals(first.solution, second.solution)
        assertEquals(first.difficulty, second.difficulty)
        assertEquals(first.ratingMetadata, second.ratingMetadata)
        assertEquals(81, first.puzzle.size)
        assertTrue(first.puzzle.any { it == 0 })
        assertEquals(1, first.solutionCount)
        assertEquals(true, first.ratingMetadata?.logicallySolved)
        val solutions = IndependentOracle(ClassicGameTypes.geometryOf(GameType.Default9x9))
            .solve(first.puzzle, limit = 2)
        assertEquals(1, solutions.size)
        assertArrayEquals(solutions.single(), first.solution)
    }

    @Test
    fun exhaustedStrictDifficultyFallsBackToAFreshUnspecifiedSearch() = runBlocking {
        val requests = mutableListOf<GameDifficulty>()
        val result = DailyChallengeGenerator.generateForDate(today) { controller, difficulty ->
            requests += difficulty
            if (requests.size == 1) throw NoRatedPuzzleException("Strict attempt budget exhausted")
            controller.generate(GameType.Default9x9, difficulty)
        }
        assertEquals(listOf(GameDifficulty.Hard, GameDifficulty.Unspecified), requests)
        assertEquals(1, result.solutionCount)
        assertEquals(true, result.ratingMetadata?.logicallySolved)
    }

    @Test
    fun evenRelaxedSearchExhaustionHasAUniqueRatedLastResort() = runBlocking {
        var calls = 0
        val result = DailyChallengeGenerator.generateForDate(today) { controller, difficulty ->
            calls++
            if (calls <= 2) throw NoRatedPuzzleException("Attempt budget exhausted")
            controller.generate(GameType.Default9x9, difficulty)
        }
        assertEquals(3, calls)
        assertEquals(1, result.puzzle.count { it == 0 })
        assertEquals(GameDifficulty.Easy, result.difficulty)
        assertEquals(true, result.ratingMetadata?.logicallySolved)
        val solutions = IndependentOracle(ClassicGameTypes.geometryOf(GameType.Default9x9))
            .solve(result.puzzle, limit = 2)
        assertEquals(1, solutions.size)
        assertArrayEquals(solutions.single(), result.solution)
    }

    @Test
    fun cancellationIsNotRetriedAsAFallback() = runBlocking {
        var calls = 0
        try {
            DailyChallengeGenerator.generateForDate(today) { _, _ ->
                calls++
                throw CancellationException("Daily screen was closed")
            }
            fail("Cancellation must propagate")
        } catch (_: CancellationException) {
            assertEquals(1, calls)
        }
    }

    @Test
    fun emptyCompletionHistoryHasNoStreak() {
        assertEquals(0, calculateDailyStreak(emptySet(), today))
    }

    @Test
    fun todayOnlyStartsAStreak() {
        assertEquals(1, calculateDailyStreak(setOf(today.toString()), today))
    }

    @Test
    fun yesterdayAndTwoEarlierDaysKeepTheStreakAlive() {
        assertEquals(3, calculateDailyStreak(datesBeforeToday(1, 2, 3), today))
    }

    @Test
    fun gapsBreakTheStreakAndOlderHistoryDoesNotRestartIt() {
        assertEquals(1, calculateDailyStreak(datesBeforeToday(0, 2, 3), today))
        assertEquals(1, calculateDailyStreak(datesBeforeToday(1, 3), today))
        assertEquals(0, calculateDailyStreak(datesBeforeToday(2, 3, 4), today))
    }

    @Test
    fun todayYesterdayAndTheDayBeforeCountTogether() {
        assertEquals(3, calculateDailyStreak(datesBeforeToday(0, 1, 2), today))
    }

    @Test
    fun malformedAndFutureDatesAreIgnored() {
        val dates = datesBeforeToday(0, 1) + setOf(
            "", "not-a-date", "2026-02-30", "2026-11-28:42", today.plusDays(1).toString()
        )
        assertEquals(2, calculateDailyStreak(dates, today))
        assertEquals(0, calculateDailyStreak(setOf(today.plusDays(1).toString()), today))
    }

    @Test
    fun streakContinuesAcrossYearBoundaries() {
        assertEquals(2, calculateDailyStreak(setOf("2026-12-31", "2026-12-30"), LocalDate.of(2027, 1, 1)))
    }

    @Test
    fun leapDayIsARealConsecutiveDay() {
        assertEquals(3, calculateDailyStreak(setOf("2024-03-01", "2024-02-29", "2024-02-28"), LocalDate.of(2024, 3, 1)))
    }

    @Test
    fun minimumLocalDateDoesNotUnderflow() {
        assertEquals(0, calculateDailyStreak(emptySet(), LocalDate.MIN))
        assertEquals(1, calculateDailyStreak(setOf(LocalDate.MIN.toString()), LocalDate.MIN))
    }

    private fun datesBeforeToday(vararg days: Long): Set<String> =
        days.map { today.minusDays(it).toString() }.toSet()
}
