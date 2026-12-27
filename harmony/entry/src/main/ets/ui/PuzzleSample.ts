import { generateKillerCages } from '../core/Generator'
import { SeededRandom } from '../core/Random'
import { Cage, Cell, GameDifficulty, GameType, difficultyStars, getBoardSpec } from '../core/Types'

export interface PuzzleSample {
  grid: Cell[][]
  cages: Cage[]
}

// Like Android's lobby artwork, this is a symmetric sample on a valid grid.
// Changing a menu choice must never start a game or alter a saved puzzle.
export function puzzleSample(type: GameType, difficulty: GameDifficulty): PuzzleSample {
  const spec = getBoardSpec(type)
  const n = spec.size
  const count = n * n
  const solution: number[] = []
  const grid: Cell[][] = []
  const density = 7 - difficultyStars(difficulty)
  for (let r = 0; r < n; r++) {
    const row: Cell[] = []
    const offset = (r % spec.sectionHeight) * spec.sectionWidth + Math.floor(r / spec.sectionHeight)
    for (let c = 0; c < n; c++) {
      const digit = (offset + c) % n + 1
      solution.push(digit)
      const position = r * n + c
      const mirror = Math.min(position, count - 1 - position)
      const visible = (mirror * 7 + 3) % 11 < density
      row.push({ row: r, col: c, value: visible ? digit : 0, locked: visible, error: false })
    }
    grid.push(row)
  }
  const cages = spec.isKiller ? generateKillerCages(solution, n, new SeededRandom(n)) : []
  return { grid, cages }
}
