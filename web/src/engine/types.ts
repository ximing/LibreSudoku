export const GAME_TYPES = ['Default6x6', 'Default9x9', 'Default12x12'] as const
export type GameType = (typeof GAME_TYPES)[number]

export const DIFFICULTIES = ['Easy', 'Moderate', 'Hard', 'Challenge'] as const
export type Difficulty = (typeof DIFFICULTIES)[number]

/** Imported puzzles are not rated with the Android technique ladder. */
export type StoredDifficulty = Difficulty | 'Custom'

export interface Geometry {
  type: GameType
  size: number
  boxHeight: number
  boxWidth: number
  label: string
}

export const GEOMETRIES: Record<GameType, Geometry> = {
  Default6x6: { type: 'Default6x6', size: 6, boxHeight: 2, boxWidth: 3, label: '6×6' },
  Default9x9: { type: 'Default9x9', size: 9, boxHeight: 3, boxWidth: 3, label: '9×9' },
  Default12x12: { type: 'Default12x12', size: 12, boxHeight: 3, boxWidth: 4, label: '12×12' },
}

export function isGameType(value: unknown): value is GameType {
  return typeof value === 'string' && (GAME_TYPES as readonly string[]).includes(value)
}

export function isDifficulty(value: unknown): value is Difficulty {
  return typeof value === 'string' && (DIFFICULTIES as readonly string[]).includes(value)
}

export function geometryOf(type: GameType): Geometry {
  return GEOMETRIES[type]
}

export function boxId(geometry: Geometry, row: number, col: number): number {
  const boxesAcross = geometry.size / geometry.boxWidth
  return Math.floor(row / geometry.boxHeight) * boxesAcross + Math.floor(col / geometry.boxWidth)
}

export function boxOrigin(geometry: Geometry, row: number, col: number): { row: number; col: number } {
  return {
    row: Math.floor(row / geometry.boxHeight) * geometry.boxHeight,
    col: Math.floor(col / geometry.boxWidth) * geometry.boxWidth,
  }
}

/** Digits 10–12 use A/B/C, matching the Android radix-13 board alphabet. */
export function digitLabel(digit: number): string {
  if (digit >= 1 && digit <= 9) return String(digit)
  if (digit === 10) return 'A'
  if (digit === 11) return 'B'
  if (digit === 12) return 'C'
  return ''
}

export function digitFromKey(key: string): number | null {
  if (/^[1-9]$/.test(key)) return Number(key)
  const letter = key.toLowerCase()
  if (letter === 'a') return 10
  if (letter === 'b') return 11
  if (letter === 'c') return 12
  return null
}

export const MISTAKE_LIMIT = 3
export const HINT_PENALTY_MS = 30_000
