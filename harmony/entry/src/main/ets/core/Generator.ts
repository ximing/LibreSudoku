import { encodeBoardValues, encodeCages } from './Codec'
import { DlxEngine } from './DlxEngine'
import { rateLogicalPuzzle } from './LogicalRater'
import { dayOfWeekFromIso, epochDayFromIso, isoFromEpochDay, SeededRandom, seedForDate } from './Random'
import {
  Cage,
  CellCoord,
  GameDifficulty,
  GameType,
  RatingMetadata,
  baseClassicType,
  getBoardSpec,
  isKillerType
} from './Types'

export interface GeneratedPuzzle {
  type: GameType
  difficulty: GameDifficulty
  initialBoard: string
  solvedBoard: string
  killerCages: string | null
  ratingMetadata: RatingMetadata
}

export interface CustomSolveResult {
  solutionCount: number // 0 = no solution, 1 = unique, 2 = multiple
  solvedBoard: string
}

interface EmptyRange {
  minEmpty: number
  maxEmpty: number
}

function targetEmptyRange(type: GameType, difficulty: GameDifficulty): EmptyRange {
  const classic = baseClassicType(type)
  if (classic === GameType.Default6x6) {
    switch (difficulty) {
      case GameDifficulty.Simple:
        return { minEmpty: 10, maxEmpty: 14 }
      case GameDifficulty.Easy:
        return { minEmpty: 14, maxEmpty: 18 }
      case GameDifficulty.Moderate:
        return { minEmpty: 20, maxEmpty: 24 }
      case GameDifficulty.Hard:
        return { minEmpty: 24, maxEmpty: 27 }
      case GameDifficulty.Challenge:
        return { minEmpty: 26, maxEmpty: 30 }
      default:
        return { minEmpty: 18, maxEmpty: 22 }
    }
  }
  if (classic === GameType.Default12x12) {
    switch (difficulty) {
      case GameDifficulty.Simple:
        return { minEmpty: 44, maxEmpty: 56 }
      case GameDifficulty.Easy:
        return { minEmpty: 56, maxEmpty: 70 }
      case GameDifficulty.Moderate:
        return { minEmpty: 72, maxEmpty: 86 }
      case GameDifficulty.Hard:
        return { minEmpty: 86, maxEmpty: 98 }
      case GameDifficulty.Challenge:
        return { minEmpty: 94, maxEmpty: 108 }
      default:
        return { minEmpty: 76, maxEmpty: 88 }
    }
  }
  // 9x9
  switch (difficulty) {
    case GameDifficulty.Simple:
      return { minEmpty: 24, maxEmpty: 34 }
    case GameDifficulty.Easy:
      return { minEmpty: 35, maxEmpty: 43 }
    case GameDifficulty.Moderate:
      return { minEmpty: 44, maxEmpty: 51 }
    case GameDifficulty.Hard:
      return { minEmpty: 49, maxEmpty: 56 }
    case GameDifficulty.Challenge:
      return { minEmpty: 53, maxEmpty: 61 }
    default:
      return { minEmpty: 45, maxEmpty: 50 }
  }
}

function difficultyRank(d: GameDifficulty): number {
  switch (d) {
    case GameDifficulty.Simple:
      return 0
    case GameDifficulty.Easy:
      return 1
    case GameDifficulty.Moderate:
      return 2
    case GameDifficulty.Hard:
      return 3
    case GameDifficulty.Challenge:
      return 4
    default:
      return 2
  }
}

/**
 * Generates Killer Sudoku contiguous orthogonal cages of size 2..5
 * with strictly unique digits per cage (matching Android CageGenerator).
 */
export function generateKillerCages(
  solution: number[],
  size: number,
  rng: SeededRandom
): Cage[] {
  const total = size * size
  const assigned: number[] = new Array<number>(total).fill(-1)
  const cages: Cage[] = []
  const order: number[] = []
  for (let i = 0; i < total; i++) order.push(i)
  rng.shuffle(order)

  const neighborsOf = (idx: number): number[] => {
    const r = Math.floor(idx / size)
    const c = idx % size
    const out: number[] = []
    if (r > 0) out.push((r - 1) * size + c)
    if (r + 1 < size) out.push((r + 1) * size + c)
    if (c > 0) out.push(r * size + (c - 1))
    if (c + 1 < size) out.push(r * size + (c + 1))
    return out
  }

  for (let oi = 0; oi < order.length; oi++) {
    const start = order[oi]
    if (assigned[start] !== -1) continue

    const cageId = cages.length + 1
    const maxSize = size === 6 ? 4 : 5
    const desiredSize = rng.nextRange(2, maxSize)
    const memberIndices: number[] = [start]
    const usedDigits = new Set<number>()
    usedDigits.add(solution[start])
    assigned[start] = cageId

    while (memberIndices.length < desiredSize) {
      const frontier: number[] = []
      const seenFrontier = new Set<number>()
      for (let m = 0; m < memberIndices.length; m++) {
        const nbs = neighborsOf(memberIndices[m])
        for (let k = 0; k < nbs.length; k++) {
          const nb = nbs[k]
          if (assigned[nb] === -1 && !seenFrontier.has(nb) && !usedDigits.has(solution[nb])) {
            seenFrontier.add(nb)
            frontier.push(nb)
          }
        }
      }
      if (frontier.length === 0) break
      const pick = frontier[rng.nextInt(frontier.length)]
      assigned[pick] = cageId
      memberIndices.push(pick)
      usedDigits.add(solution[pick])
    }

    const coords: CellCoord[] = memberIndices.map((idx: number): CellCoord => ({
      row: Math.floor(idx / size),
      col: idx % size
    }))
    coords.sort((a: CellCoord, b: CellCoord): number => (a.row !== b.row ? a.row - b.row : a.col - b.col))

    let sum = 0
    for (let m = 0; m < memberIndices.length; m++) {
      sum += solution[memberIndices[m]]
    }
    cages.push({ id: cageId, sum, cells: coords })
  }

  // Merge any single-cell orphan into an adjacent cage with no duplicate digit (size <= 5)
  for (let i = cages.length - 1; i >= 0; i--) {
    if (cages[i].cells.length !== 1) continue
    const cell = cages[i].cells[0]
    const cellIdx = cell.row * size + cell.col
    const cellDigit = solution[cellIdx]
    const nbs = neighborsOf(cellIdx)
    let merged = false
    for (let k = 0; k < nbs.length; k++) {
      const nbCageId = assigned[nbs[k]]
      const targetCage = cages.find((cg: Cage): boolean => cg.id === nbCageId)
      if (!targetCage || targetCage.cells.length >= 5) continue
      let dup = false
      for (let m = 0; m < targetCage.cells.length; m++) {
        const tc = targetCage.cells[m]
        if (solution[tc.row * size + tc.col] === cellDigit) {
          dup = true
          break
        }
      }
      if (!dup) {
        targetCage.cells.push(cell)
        targetCage.cells.sort((a: CellCoord, b: CellCoord): number =>
          a.row !== b.row ? a.row - b.row : a.col - b.col
        )
        targetCage.sum += cellDigit
        assigned[cellIdx] = targetCage.id
        cages.splice(i, 1)
        merged = true
        break
      }
    }
    if (!merged) {
      // Keep 1-cell cage if completely surrounded by duplicate-digit cages
    }
  }

  // Re-number cage IDs sequentially 1..N
  for (let i = 0; i < cages.length; i++) {
    cages[i].id = i + 1
  }
  return cages
}

interface PuzzleSearch {
  random: SeededRandom
  size: number
  sectionHeight: number
  sectionWidth: number
  total: number
  minEmpty: number
  maxEmpty: number
  targetRank: number
  checkNodeBudget: number
  difficulty: GameDifficulty
  bestPuzzle: number[] | null
  bestSolution: number[] | null
  bestRating: RatingMetadata | null
  bestScoreDiff: number
}

function createPuzzleSearch(
  type: GameType,
  difficulty: GameDifficulty,
  rng: SeededRandom | undefined,
  maxAttempts: number
): PuzzleSearch {
  const spec = getBoardSpec(type)
  const range = targetEmptyRange(type, difficulty)
  return {
    random: rng ?? SeededRandom.random(),
    size: spec.size,
    sectionHeight: spec.sectionHeight,
    sectionWidth: spec.sectionWidth,
    total: spec.size * spec.size,
    minEmpty: range.minEmpty,
    maxEmpty: range.maxEmpty,
    targetRank: difficultyRank(difficulty),
    checkNodeBudget: spec.size === 12 ? 35000 : 120000,
    difficulty,
    bestPuzzle: null,
    bestSolution: null,
    bestRating: null,
    bestScoreDiff: 999999
  }
}

function attemptLimit(size: number, maxAttempts: number): number {
  return size === 12 ? Math.min(maxAttempts, 4) : maxAttempts
}

/** One generation attempt. Returns true when the puzzle already matches the target difficulty. */
function consumeOneAttempt(search: PuzzleSearch): boolean {
  const dlx = new DlxEngine(search.size, search.sectionHeight, search.sectionWidth, search.random)
  const emptyBoard = new Array<number>(search.total).fill(0)
  const fullRes = dlx.solve(emptyBoard, 1, 500000)
  if (fullRes.solutions.length === 0) return false

  const solution = fullRes.solutions[0]
  const puzzle = solution.slice()
  const targetEmpty = search.random.nextRange(search.minEmpty, search.maxEmpty)
  const indices: number[] = []
  for (let i = 0; i < search.total; i++) indices.push(i)
  search.random.shuffle(indices)

  let removed = 0
  for (let i = 0; i < indices.length && removed < targetEmpty; i++) {
    const idx = indices[i]
    const orig = puzzle[idx]
    puzzle[idx] = 0
    if (dlx.hasAlternativeAfterRemoval(puzzle, idx, orig, search.checkNodeBudget)) {
      puzzle[idx] = orig
    } else {
      removed++
    }
  }

  const rated = rateLogicalPuzzle(puzzle, search.size, search.sectionHeight, search.sectionWidth)
  const rankDelta = Math.abs(difficultyRank(rated.difficulty) - search.targetRank)
  const emptyDelta = Math.abs(removed - Math.floor((search.minEmpty + search.maxEmpty) / 2))
  const score = rankDelta * 100 + emptyDelta
  if (score < search.bestScoreDiff) {
    search.bestScoreDiff = score
    search.bestPuzzle = puzzle
    search.bestSolution = solution
    search.bestRating = rated.metadata
  }
  if (
    search.difficulty === GameDifficulty.Unspecified ||
    (rated.difficulty === search.difficulty &&
      (rated.metadata.logicallySolved || search.difficulty === GameDifficulty.Challenge))
  ) {
    search.bestPuzzle = puzzle
    search.bestSolution = solution
    search.bestRating = rated.metadata
    return true
  }
  return false
}

function finishPuzzle(type: GameType, difficulty: GameDifficulty, search: PuzzleSearch): GeneratedPuzzle {
  let bestPuzzle = search.bestPuzzle
  let bestSolution = search.bestSolution
  let bestRating = search.bestRating
  if (!bestPuzzle || !bestSolution || !bestRating) {
    const dlx = new DlxEngine(search.size, search.sectionHeight, search.sectionWidth, search.random)
    const sol = dlx.solve(new Array<number>(search.total).fill(0), 1, 500000).solutions[0]
    bestSolution = sol
    bestPuzzle = sol.slice()
    bestPuzzle[0] = 0
    bestRating = rateLogicalPuzzle(bestPuzzle, search.size, search.sectionHeight, search.sectionWidth).metadata
  }

  let killerCagesJson: string | null = null
  const finalRating: RatingMetadata = {
    version: bestRating.version,
    tier: bestRating.tier,
    techniqueCounts: bestRating.techniqueCounts,
    logicallySolved: bestRating.logicallySolved,
    effortScore: bestRating.effortScore,
    scorePolicy: bestRating.scorePolicy
  }
  if (isKillerType(type)) {
    const cages = generateKillerCages(bestSolution, search.size, search.random)
    killerCagesJson = encodeCages(cages)
    // Match Android GamePuzzleGenerator: Killer retains the unique classical base givens + cages.
    finalRating.version = `killer-classic-base-v1:${bestRating.version}`
  }
  return {
    type,
    difficulty: difficulty === GameDifficulty.Unspecified ? GameDifficulty.Moderate : difficulty,
    initialBoard: encodeBoardValues(bestPuzzle, '0', false),
    solvedBoard: encodeBoardValues(bestSolution, '0', false),
    killerCages: killerCagesJson,
    ratingMetadata: finalRating
  }
}

function yieldUiTurn(): Promise<void> {
  return new Promise<void>((resolve: () => void) => {
    setTimeout(resolve, 0)
  })
}

/**
 * Generates a unique classic or killer Sudoku puzzle calibrated to the requested difficulty.
 */
export function generatePuzzle(
  type: GameType,
  difficulty: GameDifficulty,
  rng?: SeededRandom,
  maxAttempts: number = 14
): GeneratedPuzzle {
  const search = createPuzzleSearch(type, difficulty, rng, maxAttempts)
  const attempts = attemptLimit(search.size, maxAttempts)
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (consumeOneAttempt(search)) break
  }
  return finishPuzzle(type, difficulty, search)
}

/**
 * Same generator as `generatePuzzle`, but yields to the UI thread between attempts
 * so a 12×12 search or a 100-puzzle batch cannot trip the 3s/6s freeze watchdog.
 */
export async function generatePuzzlePaced(
  type: GameType,
  difficulty: GameDifficulty,
  rng?: SeededRandom,
  maxAttempts: number = 14
): Promise<GeneratedPuzzle> {
  const search = createPuzzleSearch(type, difficulty, rng, maxAttempts)
  const attempts = attemptLimit(search.size, maxAttempts)
  for (let attempt = 0; attempt < attempts; attempt++) {
    await yieldUiTurn()
    if (consumeOneAttempt(search)) break
  }
  return finishPuzzle(type, difficulty, search)
}

/**
 * Solves a user-created or imported puzzle and verifies whether it has 0, 1, or 2+ solutions.
 */
export function solveCustomPuzzle(boardValues: number[], type: GameType): CustomSolveResult {
  const spec = getBoardSpec(type)
  const dlx = new DlxEngine(spec.size, spec.sectionHeight, spec.sectionWidth)
  const res = dlx.solve(boardValues, 2, 1000000)
  if (res.solutions.length === 1) {
    return {
      solutionCount: 1,
      solvedBoard: encodeBoardValues(res.solutions[0], '0', false)
    }
  }
  return {
    solutionCount: res.solutions.length,
    solvedBoard: res.solutions.length > 0 ? encodeBoardValues(res.solutions[0], '0', false) : ''
  }
}

/**
 * Daily challenge difficulty schedule matching Android:
 * Mon -> Easy, Thu & Sat -> Hard, others -> Moderate.
 */
export function dailyDifficultyForDate(isoDate: string): GameDifficulty {
  const dow = dayOfWeekFromIso(isoDate) // 0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat
  if (dow === 1) return GameDifficulty.Easy
  if (dow === 4 || dow === 6) return GameDifficulty.Hard
  return GameDifficulty.Moderate
}

/**
 * Deterministic date-seeded 9x9 Daily Challenge generator.
 */
export function generateDailyChallenge(isoDate: string): GeneratedPuzzle {
  const seed = seedForDate(isoDate)
  const diff = dailyDifficultyForDate(isoDate)
  const rng = new SeededRandom(seed)
  return generatePuzzle(GameType.Default9x9, diff, rng, 16)
}

export async function generateDailyChallengePaced(isoDate: string): Promise<GeneratedPuzzle> {
  const seed = seedForDate(isoDate)
  const diff = dailyDifficultyForDate(isoDate)
  const rng = new SeededRandom(seed)
  return generatePuzzlePaced(GameType.Default9x9, diff, rng, 16)
}

/**
 * Daily streak matching Android DailyChallengeStreak.calculateDailyStreak:
 * counts consecutive ISO dates ending at today (or yesterday if today not yet done).
 */
export function calculateDailyStreak(completedDates: string[], todayIso: string): number {
  const todayEpoch = epochDayFromIso(todayIso)
  if (todayEpoch <= 0) return 0
  const validSet = new Set<string>()
  for (let i = 0; i < completedDates.length; i++) {
    const d = completedDates[i]
    const ep = epochDayFromIso(d)
    if (ep > 0 && ep <= todayEpoch) {
      validSet.add(isoFromEpochDay(ep))
    }
  }
  let cursor = validSet.has(todayIso) ? todayEpoch : todayEpoch - 1
  let streak = 0
  while (validSet.has(isoFromEpochDay(cursor))) {
    streak++
    cursor--
  }
  return streak
}
