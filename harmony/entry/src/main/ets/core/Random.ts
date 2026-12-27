/**
 * Deterministic PRNG + SplitMix64 daily seed utilities.
 * Matches Android DailyChallengeGenerator.seedForDate(LocalDate) bit-for-bit.
 */

const MASK_64: bigint = BigInt('0xffffffffffffffff')
const SIGN_BIT_64: bigint = BigInt('0x8000000000000000')
const SM_GAMMA: bigint = BigInt('0x9e3779b97f4a7c15') // -7046029254386353131 signed
const SM_MUL1: bigint = BigInt('0xbf58476d1ce4e5b9')  // -4658895280553007687 signed
const SM_MUL2: bigint = BigInt('0x94d049bb133111eb')  // -7723592293110705685 signed

export function parseIsoDateParts(isoDate: string): number[] | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim())
  if (!match) return null
  const year = parseInt(match[1], 10)
  const month = parseInt(match[2], 10)
  const day = parseInt(match[3], 10)
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const dt = new Date(Date.UTC(year, month - 1, day))
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) {
    return null
  }
  return [year, month, day]
}

export function epochDayFromIso(isoDate: string): number {
  const parts = parseIsoDateParts(isoDate)
  if (!parts) return 0
  const utcMs = Date.UTC(parts[0], parts[1] - 1, parts[2])
  return Math.floor(utcMs / 86400000)
}

export function isoFromEpochDay(epochDay: number): string {
  const dt = new Date(epochDay * 86400000)
  const y = dt.getUTCFullYear().toString().padStart(4, '0')
  const m = (dt.getUTCMonth() + 1).toString().padStart(2, '0')
  const d = dt.getUTCDate().toString().padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function todayIsoDate(now?: Date): string {
  const dt = now ?? new Date()
  const y = dt.getFullYear().toString().padStart(4, '0')
  const m = (dt.getMonth() + 1).toString().padStart(2, '0')
  const d = dt.getDate().toString().padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function dayOfWeekFromIso(isoDate: string): number {
  const parts = parseIsoDateParts(isoDate)
  if (!parts) return 0
  return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])).getUTCDay() // 0=Sun, 1=Mon, ..., 6=Sat
}

/**
 * Signed 64-bit SplitMix64 finalizer of LocalDate.toEpochDay().
 * Identical to Android DailyChallengeGenerator.seedForDate and Web engine/daily.ts.
 */
export function seedForDate(isoDate: string): bigint {
  const day = BigInt(epochDayFromIso(isoDate))
  let z = (day + SM_GAMMA) & MASK_64
  z = ((z ^ (z >> BigInt(30))) * SM_MUL1) & MASK_64
  z = ((z ^ (z >> BigInt(27))) * SM_MUL2) & MASK_64
  z = (z ^ (z >> BigInt(31))) & MASK_64
  if ((z & SIGN_BIT_64) !== BigInt(0)) {
    return z - (MASK_64 + BigInt(1))
  }
  return z
}

/**
 * Deterministic 32-bit PRNG (Mulberry32 / XorShift) supporting both number and bigint seeds.
 */
export class SeededRandom {
  private state: number

  constructor(seed: number | bigint) {
    if (typeof seed === 'bigint') {
      const low = Number(seed & BigInt('0xffffffff')) >>> 0
      const high = Number((seed >> BigInt(32)) & BigInt('0xffffffff')) >>> 0
      this.state = (low ^ Math.imul(high, 0x9e3779b1)) >>> 0
    } else {
      this.state = (seed | 0) >>> 0
    }
    if (this.state === 0) {
      this.state = 0x6d2b79f5
    }
  }

  static random(): SeededRandom {
    const t = Date.now()
    const r = Math.floor(Math.random() * 0xffffffff)
    return new SeededRandom((t ^ r) >>> 0)
  }

  nextUint32(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return (t ^ (t >>> 14)) >>> 0
  }

  nextFloat(): number {
    return this.nextUint32() / 4294967296.0
  }

  nextInt(bound: number): number {
    if (bound <= 1) return 0
    return this.nextUint32() % bound
  }

  nextRange(minInclusive: number, maxInclusive: number): number {
    if (maxInclusive <= minInclusive) return minInclusive
    return minInclusive + this.nextInt(maxInclusive - minInclusive + 1)
  }

  shuffle<T>(items: T[]): T[] {
    for (let i = items.length - 1; i > 0; i--) {
      const j = this.nextInt(i + 1)
      const tmp = items[i]
      items[i] = items[j]
      items[j] = tmp
    }
    return items
  }
}
