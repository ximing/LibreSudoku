import { generatePuzzle } from '../engine/generator.ts'
import { solveUnique } from '../engine/solver.ts'
import { geometryOf, type Difficulty, type GameType } from '../engine/types.ts'

export interface GeneratedWire {
  type: GameType
  difficulty: Difficulty
  puzzle: number[]
  solution: number[]
  seed: string
  emptyCells: number
}

interface Pending {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
  timer: ReturnType<typeof setTimeout>
}

let worker: Worker | null = null
let nextId = 1
const pending = new Map<number, Pending>()

export function generateOffThread(type: GameType, difficulty: Difficulty, seed: bigint): Promise<GeneratedWire> {
  return dispatch({ kind: 'generate', type, difficulty, seed: seed.toString() }, () => {
    const puzzle = generatePuzzle(type, difficulty, seed)
    return { ...puzzle, seed: puzzle.seed.toString() }
  }) as Promise<GeneratedWire>
}

export function analyzeOffThread(type: GameType, puzzle: number[], solution: number[] | null): Promise<{ unique: boolean; solution: number[] | null; error?: string }> {
  return dispatch({ kind: 'analyze', type, puzzle, solution }, () => {
    const solved = solveUnique(puzzle, geometryOf(type))
    if (!solved) return { unique: false, solution: null, error: 'The puzzle needs exactly one solution.' }
    if (solution && solution.some((value, index) => value !== solved[index])) {
      return { unique: false, solution: null, error: 'The supplied solution does not match the puzzle.' }
    }
    return { unique: true, solution: solved }
  }) as Promise<{ unique: boolean; solution: number[] | null; error?: string }>
}

export function cancelPuzzleWork(): void {
  failWorker(new Error('Puzzle work was cancelled.'))
}

function dispatch(message: Record<string, unknown>, fallback: () => unknown): Promise<unknown> {
  if (typeof Worker !== 'function') return macrotask(fallback)
  try {
    const current = ensureWorker()
    const id = nextId
    nextId += 1
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        failWorker(new Error('Puzzle work took too long.'))
      }, 30_000)
      pending.set(id, { resolve, reject, timer })
      current.postMessage({ ...message, id })
    })
  } catch {
    return macrotask(fallback)
  }
}

function ensureWorker(): Worker {
  if (worker) return worker
  worker = new Worker(new URL('../engine/generate.worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (event: MessageEvent<{ id: number; ok: boolean; error?: string; puzzle?: GeneratedWire; unique?: boolean; solution?: number[] | null }>) => {
    const item = pending.get(event.data.id)
    if (!item) return
    pending.delete(event.data.id)
    clearTimeout(item.timer)
    if (!event.data.ok && event.data.error && event.data.unique === undefined && !event.data.puzzle) {
      item.reject(new Error(event.data.error))
      return
    }
    item.resolve(event.data.puzzle ?? { unique: event.data.unique === true, solution: event.data.solution ?? null, error: event.data.error })
  }
  worker.onerror = () => {
    failWorker(new Error('The puzzle worker stopped.'))
  }
  return worker
}

function failWorker(error: Error): void {
  worker?.terminate()
  worker = null
  for (const item of pending.values()) {
    clearTimeout(item.timer)
    item.reject(error)
  }
  pending.clear()
}

function macrotask(fallback: () => unknown): Promise<unknown> {
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      try {
        resolve(fallback())
      } catch (error) {
        reject(error instanceof Error ? error : new Error('Puzzle work failed'))
      }
    }, 0)
  })
}
