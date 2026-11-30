import { generatePuzzle } from './generator.ts'
import { solveUnique } from './solver.ts'
import { geometryOf, isDifficulty, isGameType, type Difficulty, type GameType } from './types.ts'

interface GenerateRequest {
  kind: 'generate'
  id: number
  type: GameType
  difficulty: Difficulty
  seed: string
}

interface AnalyzeRequest {
  kind: 'analyze'
  id: number
  type: GameType
  puzzle: number[]
  solution: number[] | null
}

type WorkerRequest = GenerateRequest | AnalyzeRequest

const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null
  postMessage: (message: unknown) => void
}

scope.onmessage = (event) => {
  const message = event.data
  try {
    if (message.kind === 'generate') {
      if (!isGameType(message.type) || !isDifficulty(message.difficulty)) throw new Error('Unknown puzzle request')
      const puzzle = generatePuzzle(message.type, message.difficulty, BigInt(message.seed))
      scope.postMessage({
        id: message.id,
        ok: true,
        puzzle: { ...puzzle, seed: puzzle.seed.toString() },
      })
      return
    }
    if (!isGameType(message.type)) throw new Error('Unknown puzzle type')
    const solution = solveUnique(message.puzzle, geometryOf(message.type))
    if (!solution) {
      scope.postMessage({ id: message.id, ok: true, unique: false, solution: null, error: 'The puzzle needs exactly one solution.' })
      return
    }
    if (message.solution && message.solution.some((value, index) => value !== solution[index])) {
      scope.postMessage({ id: message.id, ok: true, unique: false, solution: null, error: 'The supplied solution does not match the puzzle.' })
      return
    }
    scope.postMessage({ id: message.id, ok: true, unique: true, solution })
  } catch (error) {
    scope.postMessage({ id: message.id, ok: false, error: error instanceof Error ? error.message : 'Puzzle work failed' })
  }
}
