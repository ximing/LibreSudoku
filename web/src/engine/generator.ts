import { indexPicker, randomFromSeed } from './random.ts'
import { countSolutions, fillGrid } from './solver.ts'
import { geometryOf, type Difficulty, type GameType, type Geometry } from './types.ts'

/**
 * Empty-cell targets. These are clue-density bands, not the Android technique rating.
 * Hard removes more clues than Easy. Generation stops early when another removal would
 * duplicate a solution or exhaust the node budget, and still returns a unique puzzle.
 */
const EMPTY_TARGETS: Record<GameType, Record<Difficulty, number>> = {
  Default6x6: { Easy: 14, Moderate: 20, Hard: 24, Challenge: 28 },
  Default9x9: { Easy: 36, Moderate: 46, Hard: 52, Challenge: 56 },
  Default12x12: { Easy: 54, Moderate: 70, Hard: 84, Challenge: 96 },
}

const NODE_BUDGET: Record<GameType, number> = {
  Default6x6: 20_000,
  Default9x9: 40_000,
  Default12x12: 25_000,
}

export interface GeneratedPuzzle {
  type: GameType
  difficulty: Difficulty
  puzzle: number[]
  solution: number[]
  seed: bigint
  emptyCells: number
}

export function generatePuzzle(type: GameType, difficulty: Difficulty, seed: bigint): GeneratedPuzzle {
  const geometry = geometryOf(type)
  const random = randomFromSeed(seed)
  const solution = fillGrid(geometry, indexPicker(random))
  if (!solution) throw new Error('Could not fill a complete grid')
  const puzzle = carve(solution, geometry, EMPTY_TARGETS[type][difficulty], random, NODE_BUDGET[type])
  const emptyCells = puzzle.filter((value) => value === 0).length
  return { type, difficulty, puzzle, solution, seed, emptyCells }
}

function carve(
  solution: readonly number[],
  geometry: Geometry,
  targetEmpties: number,
  random: () => number,
  maxNodes: number,
): number[] {
  const puzzle = solution.slice()
  const order = shuffle(puzzle.map((_, index) => index), random)
  let emptied = 0
  for (const index of order) {
    if (emptied >= targetEmpties) break
    const saved = puzzle[index]!
    if (saved === 0) continue
    puzzle[index] = 0
    const count = countSolutions(puzzle, geometry, { limit: 2, maxNodes })
    if (!count.exhausted || count.solutions !== 1) puzzle[index] = saved
    else emptied += 1
  }
  return puzzle
}

function shuffle(values: number[], random: () => number): number[] {
  const copy = values.slice()
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1))
    const current = copy[index]!
    copy[index] = copy[swap]!
    copy[swap] = current
  }
  return copy
}
