package com.kaajjo.libresudoku.core.daily

import com.kaajjo.libresudoku.core.qqwing.GameDifficulty
import com.kaajjo.libresudoku.core.qqwing.GameType
import com.kaajjo.libresudoku.core.qqwing.GenerationProfile
import com.kaajjo.libresudoku.core.qqwing.NoRatedPuzzleException
import com.kaajjo.libresudoku.core.qqwing.QQWingControllerV2
import com.kaajjo.libresudoku.core.qqwing.models.QQWingResult
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.format.DateTimeParseException
import kotlin.random.Random

object DailyChallengeGenerator {
    // Attempt/node/operation budgets determine the result, never device speed or wall time.
    private const val REPLAY_STABLE_TIME_BUDGET = Long.MAX_VALUE / 1_000_000L
    private const val STRICT_ATTEMPTS = 64

    fun difficultyForDate(date: LocalDate): GameDifficulty = when (date.dayOfWeek) {
        DayOfWeek.MONDAY -> GameDifficulty.Easy
        DayOfWeek.THURSDAY, DayOfWeek.SATURDAY -> GameDifficulty.Hard
        else -> GameDifficulty.Moderate
    }

    /** SplitMix64 finalisation of the epoch day; independent of locale and time zone. */
    fun seedForDate(date: LocalDate): Long {
        var seed = date.toEpochDay() + -7046029254386353131L
        seed = (seed xor (seed ushr 30)) * -4658895280553007687L
        seed = (seed xor (seed ushr 27)) * -7723592293110705685L
        return seed xor (seed ushr 31)
    }

    /** Fresh controllers make each day's puzzle repeatable, including its bounded fallbacks. */
    suspend fun generateForDate(date: LocalDate): QQWingResult = generateForDate(date) { controller, difficulty ->
        controller.generate(GameType.Default9x9, difficulty)
    }

    /** Explicit generation seam for exercising search exhaustion/cancellation in unit tests. */
    internal suspend fun generateForDate(
        date: LocalDate,
        generate: suspend (QQWingControllerV2, GameDifficulty) -> QQWingResult
    ): QQWingResult {
        val seed = seedForDate(date)
        try {
            return generate(QQWingControllerV2(
                random = Random(seed),
                maxGenerationAttempts = STRICT_ATTEMPTS,
                maxGenerationMillis = REPLAY_STABLE_TIME_BUDGET
            ), difficultyForDate(date))
        } catch (_: NoRatedPuzzleException) {
            // Keep a unique, fully rated daily puzzle even when its intended tier is elusive.
        }
        try {
            return generate(QQWingControllerV2(
                random = Random(seed),
                maxGenerationMillis = REPLAY_STABLE_TIME_BUDGET
            ), GameDifficulty.Unspecified)
        } catch (_: NoRatedPuzzleException) {
            // A one-hole board is always uniquely solvable and logically rateable. This last
            // resort prevents even relaxed search exhaustion from losing the daily challenge.
        }
        return generate(QQWingControllerV2(
            random = Random(seed),
            maxGenerationAttempts = 1,
            maxSearchNodesPerCheck = Long.MAX_VALUE,
            maxGenerationMillis = REPLAY_STABLE_TIME_BUDGET,
            profileFor = { GenerationProfile(mapOf(GameDifficulty.Unspecified to (1..1))) }
        ), GameDifficulty.Unspecified)
    }
}

object DailyChallengeStreak {
    /** Missing today keeps yesterday's streak alive; malformed/future dates do not extend it. */
    fun calculateDailyStreak(completedDates: Set<String>, today: LocalDate = LocalDate.now()): Int {
        val dates = completedDates.mapNotNull { value ->
            try {
                LocalDate.parse(value)
            } catch (_: DateTimeParseException) {
                null
            }
        }.toSet()
        var day = if (today in dates) today else {
            if (today == LocalDate.MIN) return 0
            today.minusDays(1)
        }
        var streak = 0
        while (day in dates) {
            streak++
            if (day == LocalDate.MIN) break
            day = day.minusDays(1)
        }
        return streak
    }
}
