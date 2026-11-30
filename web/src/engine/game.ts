import { conflictMask } from './solver.ts'
import {
  geometryOf,
  HINT_PENALTY_MS,
  MISTAKE_LIMIT,
  type GameType,
  type Geometry,
  type StoredDifficulty,
} from './types.ts'

export type PlayStatus = 'playing' | 'paused' | 'won' | 'gaveUp' | 'mistakeLimit'

export interface HistoryFrame {
  values: number[]
  notes: number[]
}

export type MistakeHighlight = 'off' | 'conflict' | 'solution'

export interface PlayState {
  id: string
  uid: number
  type: GameType
  difficulty: StoredDifficulty
  givens: number[]
  solution: number[]
  values: number[]
  notes: number[]
  selected: number | null
  notesMode: boolean
  elapsedMs: number
  mistakes: number
  hintsUsed: number
  notesTaken: number
  status: PlayStatus
  undo: HistoryFrame[]
  redo: HistoryFrame[]
  revealSolution: boolean
  dailyDate?: string
  startedAt: number
  updatedAt: number
  finishedAt?: number
  scoreSubmitted: boolean
}

export interface PlayInput {
  id: string
  uid: number
  type: GameType
  difficulty: StoredDifficulty
  givens: number[]
  solution: number[]
  now: number
  dailyDate?: string
  values?: number[]
  notes?: number[]
  elapsedMs?: number
  mistakes?: number
  hintsUsed?: number
  notesTaken?: number
  status?: PlayStatus
  undo?: HistoryFrame[]
  redo?: HistoryFrame[]
  startedAt?: number
  finishedAt?: number
  scoreSubmitted?: boolean
  selected?: number | null
  notesMode?: boolean
}

const MAX_HISTORY = 200

export function createPlay(input: PlayInput): PlayState {
  const geometry = geometryOf(input.type)
  const cellCount = geometry.size * geometry.size
  if (input.givens.length !== cellCount || input.solution.length !== cellCount) {
    throw new Error('Board size does not match the puzzle type')
  }
  const values = (input.values ?? input.givens).slice()
  const notes = (input.notes ?? Array.from({ length: cellCount }, () => 0)).slice()
  return {
    id: input.id,
    uid: input.uid,
    type: input.type,
    difficulty: input.difficulty,
    givens: input.givens.slice(),
    solution: input.solution.slice(),
    values,
    notes,
    selected: input.selected ?? null,
    notesMode: input.notesMode ?? false,
    elapsedMs: input.elapsedMs ?? 0,
    mistakes: input.mistakes ?? 0,
    hintsUsed: input.hintsUsed ?? 0,
    notesTaken: input.notesTaken ?? 0,
    status: input.status ?? 'playing',
    undo: input.undo?.map(cloneFrame) ?? [],
    redo: input.redo?.map(cloneFrame) ?? [],
    revealSolution: false,
    dailyDate: input.dailyDate,
    startedAt: input.startedAt ?? input.now,
    updatedAt: input.now,
    finishedAt: input.finishedAt,
    scoreSubmitted: input.scoreSubmitted ?? false,
  }
}

export function isTerminal(status: PlayStatus): boolean {
  return status === 'won' || status === 'gaveUp' || status === 'mistakeLimit'
}

export function canRestart(status: PlayStatus): boolean {
  return status !== 'won'
}

export function remainingCounts(state: PlayState): number[] {
  const size = geometryOf(state.type).size
  const counts = Array.from({ length: size }, () => size)
  for (const value of state.values) {
    if (value >= 1 && value <= size) counts[value - 1] = (counts[value - 1] ?? 0) - 1
  }
  return counts
}

export function cellConflicts(state: PlayState): boolean[] {
  return conflictMask(state.values, geometryOf(state.type))
}

/** Entered cells that should be marked wrong. Givens are never marked. */
export function markedErrors(state: PlayState, highlight: MistakeHighlight): boolean[] {
  if (highlight === 'off') return state.values.map(() => false)
  if (highlight === 'solution') {
    return state.values.map((value, index) => state.givens[index] === 0 && value !== 0 && value !== state.solution[index])
  }
  const conflicts = conflictMask(state.values, geometryOf(state.type))
  return conflicts.map((conflict, index) => conflict && state.givens[index] === 0 && (state.values[index] ?? 0) !== 0)
}

export function tick(state: PlayState, deltaMs: number, now: number): PlayState {
  if (state.status !== 'playing' || deltaMs <= 0) return state
  return { ...state, elapsedMs: state.elapsedMs + deltaMs, updatedAt: now }
}

export function selectCell(state: PlayState, index: number | null): PlayState {
  if (isTerminal(state.status)) return state
  if (index !== null) {
    const size = geometryOf(state.type).size
    if (index < 0 || index >= size * size) return state
  }
  return { ...state, selected: index }
}

export function moveSelection(state: PlayState, rowStep: number, colStep: number): PlayState {
  if (isTerminal(state.status)) return state
  const size = geometryOf(state.type).size
  const current = state.selected ?? 0
  const row = Math.min(size - 1, Math.max(0, Math.floor(current / size) + rowStep))
  const col = Math.min(size - 1, Math.max(0, (current % size) + colStep))
  return { ...state, selected: row * size + col }
}

export function toggleNotes(state: PlayState): PlayState {
  if (isTerminal(state.status) || state.status === 'paused') return state
  return { ...state, notesMode: !state.notesMode }
}

export function togglePause(state: PlayState, now: number): PlayState {
  if (isTerminal(state.status)) return state
  return {
    ...state,
    status: state.status === 'paused' ? 'playing' : 'paused',
    selected: null,
    updatedAt: now,
  }
}

export function enterDigit(
  state: PlayState,
  digit: number,
  now: number,
  mistakesLimited: boolean,
  highlight: MistakeHighlight = 'conflict',
): PlayState {
  if (!canEdit(state)) return state
  const geometry = geometryOf(state.type)
  if (digit < 1 || digit > geometry.size) return state
  const index = state.selected
  if (index === null || state.givens[index] !== 0) return state
  if (state.notesMode) return toggleNote(state, index, digit, now)
  const next = beginMove(state, now)
  if (state.values[index] === digit) {
    next.values[index] = 0
    next.notes[index] = 0
    return touch(next, now)
  }
  next.values[index] = digit
  clearPlacedNotes(next.notes, geometry, index, digit)
  if (markedErrors(next, highlight)[index]) next.mistakes += 1
  return conclude(next, mistakesLimited, now)
}

export function erase(state: PlayState, now: number): PlayState {
  if (!canEdit(state) || state.selected === null) return state
  const index = state.selected
  if (state.givens[index] !== 0) return state
  if (state.values[index] === 0 && (state.notes[index] ?? 0) === 0) return state
  const next = beginMove(state, now)
  next.values[index] = 0
  next.notes[index] = 0
  return touch(next, now)
}

export function undo(state: PlayState, now: number): PlayState {
  if (isTerminal(state.status) || state.status === 'paused' || state.undo.length === 0) return state
  const frame = state.undo[state.undo.length - 1]!
  return {
    ...state,
    values: frame.values.slice(),
    notes: frame.notes.slice(),
    undo: state.undo.slice(0, -1),
    redo: [...state.redo, capture(state)].slice(-MAX_HISTORY),
    updatedAt: now,
  }
}

export function redo(state: PlayState, now: number): PlayState {
  if (isTerminal(state.status) || state.status === 'paused' || state.redo.length === 0) return state
  const frame = state.redo[state.redo.length - 1]!
  return {
    ...state,
    values: frame.values.slice(),
    notes: frame.notes.slice(),
    redo: state.redo.slice(0, -1),
    undo: [...state.undo, capture(state)].slice(-MAX_HISTORY),
    updatedAt: now,
  }
}

export function hint(state: PlayState, now: number, mistakesLimited: boolean): PlayState {
  if (!canEdit(state) || state.selected === null) return state
  const index = state.selected
  if (state.givens[index] !== 0) return state
  const answer = state.solution[index] ?? 0
  if (answer === 0 || state.values[index] === answer) return state
  const next = beginMove(state, now)
  next.values[index] = answer
  next.notes[index] = 0
  clearPlacedNotes(next.notes, geometryOf(state.type), index, answer)
  next.hintsUsed += 1
  next.elapsedMs += HINT_PENALTY_MS
  return conclude(next, mistakesLimited, now)
}

export function giveUp(state: PlayState, now: number): PlayState {
  if (isTerminal(state.status)) return state
  return finish(state, 'gaveUp', now)
}

export function restart(state: PlayState, now: number, resetTimer = true): PlayState {
  if (!canRestart(state.status)) return state
  return {
    ...state,
    values: state.givens.slice(),
    notes: Array.from({ length: state.givens.length }, () => 0),
    selected: null,
    notesMode: false,
    elapsedMs: resetTimer ? 0 : state.elapsedMs,
    mistakes: 0,
    hintsUsed: 0,
    notesTaken: 0,
    status: 'playing',
    undo: [],
    redo: [],
    revealSolution: false,
    updatedAt: now,
    finishedAt: undefined,
    scoreSubmitted: false,
  }
}

export function setReveal(state: PlayState, reveal: boolean): PlayState {
  if (!isTerminal(state.status)) return state
  return { ...state, revealSolution: reveal }
}

function canEdit(state: PlayState): boolean {
  return state.status === 'playing'
}

function beginMove(state: PlayState, now: number): PlayState {
  return {
    ...state,
    values: state.values.slice(),
    notes: state.notes.slice(),
    undo: [...state.undo, capture(state)].slice(-MAX_HISTORY),
    redo: [],
    updatedAt: now,
  }
}

function capture(state: PlayState): HistoryFrame {
  return { values: state.values.slice(), notes: state.notes.slice() }
}

function cloneFrame(frame: HistoryFrame): HistoryFrame {
  return { values: frame.values.slice(), notes: frame.notes.slice() }
}

function toggleNote(state: PlayState, index: number, digit: number, now: number): PlayState {
  if (state.values[index] !== 0) return state
  const bit = 1 << digit
  const next = beginMove(state, now)
  const existing = next.notes[index] ?? 0
  next.notes[index] = existing ^ bit
  if ((existing & bit) === 0) next.notesTaken += 1
  return touch(next, now)
}

function clearPlacedNotes(notes: number[], geometry: Geometry, index: number, digit: number): void {
  const bit = ~(1 << digit)
  const { size, boxHeight, boxWidth } = geometry
  const row = Math.floor(index / size)
  const col = index % size
  notes[index] = 0
  for (let cursor = 0; cursor < size * size; cursor += 1) {
    const peerRow = Math.floor(cursor / size)
    const peerCol = cursor % size
    const sameBox = Math.floor(peerRow / boxHeight) === Math.floor(row / boxHeight)
      && Math.floor(peerCol / boxWidth) === Math.floor(col / boxWidth)
    if (peerRow === row || peerCol === col || sameBox) notes[cursor] = (notes[cursor] ?? 0) & bit
  }
}

function conclude(state: PlayState, mistakesLimited: boolean, now: number): PlayState {
  if (state.values.every((value, index) => value === state.solution[index])) return finish(state, 'won', now)
  if (mistakesLimited && state.mistakes >= MISTAKE_LIMIT) return finish(state, 'mistakeLimit', now)
  return state
}

function finish(state: PlayState, status: PlayStatus, now: number): PlayState {
  return {
    ...state,
    status,
    selected: null,
    notesMode: false,
    finishedAt: state.finishedAt ?? now,
    updatedAt: now,
  }
}

function touch(state: PlayState, now: number): PlayState {
  return { ...state, updatedAt: now }
}
