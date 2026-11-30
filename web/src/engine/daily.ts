import type { Difficulty } from './types.ts'

const MASK64 = (1n << 64n) - 1n
const SIGNED = 1n << 63n

function u64(value: bigint): bigint {
  return value & MASK64
}

function ushr64(value: bigint, bits: number): bigint {
  return u64(value) >> BigInt(bits)
}

function signed64(value: bigint): bigint {
  const bits = u64(value)
  return bits >= SIGNED ? bits - (1n << 64n) : bits
}

/** Days since 1970-01-01 for a civil `YYYY-MM-DD` date. Matches `LocalDate.toEpochDay`. */
export function epochDay(isoDate: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const utc = Date.UTC(year, month - 1, day)
  const check = new Date(utc)
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null
  return Math.floor(utc / 86_400_000)
}

/**
 * SplitMix64 finaliser of the epoch day, matching `DailyChallengeGenerator.seedForDate`.
 * The puzzle produced from this seed is deterministic in the web generator. It is not
 * the Android QQWing puzzle for that date.
 */
export function seedForDate(isoDate: string): bigint | null {
  const day = epochDay(isoDate)
  if (day === null) return null
  let seed = u64(BigInt(day) + -7046029254386353131n)
  seed = u64((seed ^ ushr64(seed, 30)) * -4658895280553007687n)
  seed = u64((seed ^ ushr64(seed, 27)) * -7723592293110705685n)
  seed = seed ^ ushr64(seed, 31)
  return signed64(seed)
}

/** Monday easy, Thursday and Saturday hard, every other day moderate. */
export function difficultyForDate(isoDate: string): Difficulty | null {
  const day = epochDay(isoDate)
  if (day === null) return null
  // 1970-01-01 was a Thursday. Epoch day 0 -> Thursday.
  const weekday = (day + 4) % 7
  if (weekday === 1) return 'Easy'
  if (weekday === 4 || weekday === 6) return 'Hard'
  return 'Moderate'
}

export function localIsoDate(now = new Date()): string {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function addDays(isoDate: string, days: number): string | null {
  const epoch = epochDay(isoDate)
  if (epoch === null) return null
  const next = new Date((epoch + days) * 86_400_000)
  const year = next.getUTCFullYear()
  const month = String(next.getUTCMonth() + 1).padStart(2, '0')
  const day = String(next.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/**
 * Android `DailyChallengeStreak.calculateDailyStreak`.
 * Missing today keeps yesterday's streak. Malformed and future dates do not extend it.
 */
export function dailyStreak(completedDates: readonly string[], today: string): number {
  const valid = new Set<string>()
  for (const value of completedDates) {
    if (epochDay(value) !== null) valid.add(value)
  }
  let day = valid.has(today) ? today : addDays(today, -1)
  if (day === null) return 0
  let streak = 0
  while (valid.has(day)) {
    streak += 1
    const previous = addDays(day, -1)
    if (previous === null) break
    day = previous
  }
  return streak
}

export function bestDailyStreak(completedDates: readonly string[]): number {
  const days = [...new Set(completedDates.filter((value) => epochDay(value) !== null))].sort()
  let best = 0
  let run = 0
  let previous: string | null = null
  for (const day of days) {
    if (previous && addDays(previous, 1) === day) run += 1
    else run = 1
    previous = day
    if (run > best) best = run
  }
  return best
}
