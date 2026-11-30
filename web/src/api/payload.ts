import { boardToString, notesFromString, notesToString, stringToBoard } from '../engine/codec.ts'
import { epochDay } from '../engine/daily.ts'
import { isValidComplete } from '../engine/solver.ts'
import type { PlayState, PlayStatus } from '../engine/game.ts'
import { geometryOf, isGameType, type GameType } from '../engine/types.ts'

export interface LocalRecord {
  boardUid: number
  type: GameType
  difficulty: string
  completedAt: number
  timeMs: number
  mistakes: number
  hintsUsed: number
  dailyDate?: string
  raw?: Record<string, unknown>
}

export interface PreservedCloud {
  folders: unknown[]
  boards: unknown[]
  savedGames: unknown[]
  records: unknown[]
}

export interface CloudGameFields {
  uid: number
  type: GameType
  difficulty: string
  givens: number[]
  solution: number[]
  values: number[]
  notes: number[]
  elapsedMs: number
  mistakes: number
  hintsUsed: number
  status: PlayStatus
  startedAt: number
  updatedAt: number
  finishedAt?: number
  rawBoard?: Record<string, unknown> | null
  rawSaved?: Record<string, unknown> | null
}

export interface BuiltPayloadInput {
  games: CloudGameFields[]
  records: LocalRecord[]
  preserved: PreservedCloud
  dailyEntry: { dateIso: string; boardUid: number } | null
  dailyCompleted: string[]
}

export interface ReadPayloadResult {
  games: Array<Omit<PlayState, 'id' | 'scoreSubmitted' | 'revealSolution' | 'selected' | 'notesMode' | 'undo' | 'redo' | 'hintsUsed' | 'scoreSubmitted'> & {
    hintsUsed: number
    rawBoard: Record<string, unknown> | null
    rawSaved: Record<string, unknown> | null
  }>
  records: LocalRecord[]
  preserved: PreservedCloud
  dailyEntry: { dateIso: string; boardUid: number } | null
  dailyCompleted: string[]
}

const CLASSIC = new Set<GameType>(['Default6x6', 'Default9x9', 'Default12x12'])

export function emptyPreserved(): PreservedCloud {
  return { folders: [], boards: [], savedGames: [], records: [] }
}

export function buildCloudPayload(input: BuiltPayloadInput): Record<string, unknown> {
  const owned = new Set(input.games.map((game) => game.uid))
  const boards = [
    ...input.games.map(boardJson),
    ...input.preserved.boards.filter((board) => !owned.has(numericId(board, 'uid'))),
  ].sort(byNumeric('uid'))
  const savedGames = [
    ...input.games.map(savedJson),
    ...input.preserved.savedGames.filter((saved) => !owned.has(numericId(saved, 'uid'))),
  ].sort(byNumeric('uid'))
  const recordIds = new Set(input.records.map((record) => record.boardUid))
  const records = [
    ...input.records.map(recordJson),
    ...input.preserved.records.filter((record) => !recordIds.has(numericId(record, 'board_uid'))),
  ].sort(byNumeric('board_uid'))
  const payload: Record<string, unknown> = {
    boards,
    savedGames,
    records,
    folders: [...input.preserved.folders].sort(byNumeric('uid')),
    dailyCompletedDates: [...new Set(input.dailyCompleted.filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date)))].sort(),
  }
  if (input.dailyEntry) payload.dailyChallengeEntry = { dateIso: input.dailyEntry.dateIso, boardUid: input.dailyEntry.boardUid }
  return payload
}

export function readCloudPayload(payload: unknown): ReadPayloadResult | { error: string } {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return { error: 'Cloud save is not an object.' }
  const body = payload as Record<string, unknown>
  if (!Array.isArray(body.boards) || !Array.isArray(body.savedGames) || !Array.isArray(body.records) || !Array.isArray(body.folders)) {
    return { error: 'Cloud save is missing boards, saved games, records, or folders.' }
  }
  const savedByUid = new Map<number, Record<string, unknown>>()
  const preservedSaved: unknown[] = []
  for (const saved of body.savedGames) {
    if (!isRecord(saved) || !isSafeInt(saved.uid)) {
      preservedSaved.push(saved)
      continue
    }
    if (savedByUid.has(saved.uid)) return { error: 'Cloud save contains duplicate saved games.' }
    savedByUid.set(saved.uid, saved)
  }
  const games: ReadPayloadResult['games'] = []
  const preservedBoards: unknown[] = []
  const boardUids = new Set<number>()
  for (const board of body.boards) {
    if (isRecord(board) && isSafeInt(board.uid)) {
      if (boardUids.has(board.uid)) return { error: 'Cloud save contains duplicate boards.' }
      boardUids.add(board.uid)
    }
    const parsed = readBoard(board, savedByUid)
    if (!parsed) {
      preservedBoards.push(board)
      if (isRecord(board) && isSafeInt(board.uid)) {
        const saved = savedByUid.get(board.uid)
        if (saved) preservedSaved.push(saved)
      }
      continue
    }
    games.push(parsed)
  }
  for (const [uid, saved] of savedByUid) {
    if (!boardUids.has(uid)) preservedSaved.push(saved)
  }
  const gameUids = new Set(games.map((game) => game.uid))
  const records: LocalRecord[] = []
  const preservedRecords: unknown[] = []
  for (const record of body.records) {
    const parsed = readRecord(record)
    if (!parsed || !gameUids.has(parsed.boardUid)) {
      preservedRecords.push(record)
      continue
    }
    const game = games.find((item) => item.uid === parsed.boardUid)
    records.push({ ...parsed, mistakes: game?.mistakes ?? 0, hintsUsed: 0 })
  }
  let dailyEntry: { dateIso: string; boardUid: number } | null = null
  const entry = body.dailyChallengeEntry
  if (entry !== undefined && entry !== null) {
    if (!isRecord(entry) || typeof entry.dateIso !== 'string' || epochDay(entry.dateIso) === null
      || !isSafeInt(entry.boardUid) || entry.boardUid <= 0 || !boardUids.has(entry.boardUid)) {
      return { error: 'Cloud save contains an invalid daily challenge.' }
    }
    dailyEntry = { dateIso: entry.dateIso, boardUid: entry.boardUid }
  }
  if (body.dailyCompletedDates !== undefined && (!Array.isArray(body.dailyCompletedDates)
    || body.dailyCompletedDates.some((date) => typeof date !== 'string' || epochDay(date) === null))) {
    return { error: 'Cloud save contains an invalid daily completion date.' }
  }
  const dailyCompleted = Array.isArray(body.dailyCompletedDates)
    ? [...new Set(body.dailyCompletedDates.filter((date): date is string => typeof date === 'string'))]
    : []
  return {
    games,
    records,
    preserved: { folders: body.folders.slice(), boards: preservedBoards, savedGames: preservedSaved, records: preservedRecords },
    dailyEntry,
    dailyCompleted,
  }
}

export function gameFields(game: PlayState, rawBoard: Record<string, unknown> | null, rawSaved: Record<string, unknown> | null): CloudGameFields {
  return {
    uid: game.uid,
    type: game.type,
    difficulty: game.difficulty,
    givens: game.givens,
    solution: game.solution,
    values: game.values,
    notes: game.notes,
    elapsedMs: game.elapsedMs,
    mistakes: game.mistakes,
    hintsUsed: game.hintsUsed,
    status: game.status,
    startedAt: game.startedAt,
    updatedAt: game.updatedAt,
    finishedAt: game.finishedAt,
    rawBoard,
    rawSaved,
  }
}

function preservedFields(value: Record<string, unknown> | null | undefined): Record<string, unknown> {
  return value ?? {}
}

function boardJson(game: CloudGameFields): Record<string, unknown> {
  return {
    ...preservedFields(game.rawBoard),
    uid: game.uid,
    initialBoard: boardToString(game.givens),
    solvedBoard: boardToString(game.solution),
    difficulty: typeof game.rawBoard?.difficulty === 'string' ? game.rawBoard.difficulty : game.difficulty,
    type: typeof game.rawBoard?.type === 'string' ? game.rawBoard.type : game.type,
  }
}

function savedJson(game: CloudGameFields): Record<string, unknown> {
  const terminal = game.status === 'won' || game.status === 'gaveUp' || game.status === 'mistakeLimit'
  const saved: Record<string, unknown> = {
    ...preservedFields(game.rawSaved),
    uid: game.uid,
    currentBoard: boardToString(game.values),
    notes: notesToString(game.notes, geometryOf(game.type).size),
    timer: Math.max(0, Math.floor(game.elapsedMs / 1000)),
    completed: terminal,
    giveUp: game.status === 'gaveUp' || game.status === 'mistakeLimit',
    mistakes: Math.max(0, Math.floor(game.mistakes)),
    canContinue: !terminal,
    lastPlayed: Math.floor(game.updatedAt / 1000),
    startedAt: Math.floor(game.startedAt / 1000),
  }
  if (terminal && game.finishedAt) saved.finishedAt = Math.floor(game.finishedAt / 1000)
  else delete saved.finishedAt
  return saved
}

function recordJson(record: LocalRecord): Record<string, unknown> {
  return {
    ...preservedFields(record.raw),
    board_uid: record.boardUid,
    type: record.type,
    difficulty: record.difficulty,
    date: Math.floor(record.completedAt / 1000),
    time: Math.max(0, Math.floor(record.timeMs / 1000)),
  }
}

function readBoard(board: unknown, savedByUid: Map<number, Record<string, unknown>>): ReadPayloadResult['games'][number] | null {
  if (!isRecord(board) || !isSafeInt(board.uid) || board.uid <= 0 || !isGameType(board.type) || !CLASSIC.has(board.type)) return null
  if (typeof board.difficulty !== 'string' || typeof board.initialBoard !== 'string' || typeof board.solvedBoard !== 'string') return null
  const geometry = geometryOf(board.type)
  const givens = stringToBoard(board.initialBoard, geometry.size)
  const solution = stringToBoard(board.solvedBoard, geometry.size)
  if (!givens || !solution || !isValidComplete(solution, geometry)) return null
  if (givens.some((value, index) => value !== 0 && value !== solution[index])) return null
  const saved = savedByUid.get(board.uid)
  const current = saved && typeof saved.currentBoard === 'string' ? stringToBoard(saved.currentBoard, geometry.size) : givens
  const notes = saved && typeof saved.notes === 'string' ? notesFromString(saved.notes, geometry.size) : Array.from({ length: geometry.size * geometry.size }, () => 0)
  if (!current || !notes) return null
  const completed = saved?.completed === true
  const giveUp = saved?.giveUp === true
  const status: PlayStatus = completed ? (giveUp ? 'gaveUp' : 'won') : 'playing'
  if (status === 'won' && current.some((value, index) => value !== solution[index])) return null
  const startedAt = timestampMs(saved?.startedAt) ?? Date.now()
  const updatedAt = timestampMs(saved?.lastPlayed) ?? startedAt
  return {
    uid: board.uid,
    type: board.type,
    difficulty: board.difficulty === 'Easy' || board.difficulty === 'Moderate' || board.difficulty === 'Hard' || board.difficulty === 'Challenge' || board.difficulty === 'Custom'
      ? board.difficulty
      : 'Custom',
    givens,
    solution,
    values: current.map((value, index) => (givens[index] ? givens[index]! : value)),
    notes,
    elapsedMs: Math.max(0, (seconds(saved?.timer) ?? 0) * 1000),
    mistakes: typeof saved?.mistakes === 'number' && saved.mistakes >= 0 ? Math.floor(saved.mistakes) : 0,
    hintsUsed: 0,
    notesTaken: 0,
    status,
    dailyDate: undefined,
    startedAt,
    updatedAt,
    finishedAt: timestampMs(saved?.finishedAt) ?? undefined,
    rawBoard: board,
    rawSaved: saved ?? null,
  }
}

function readRecord(record: unknown): Omit<LocalRecord, 'mistakes' | 'hintsUsed'> | null {
  if (!isRecord(record) || !isSafeInt(record.board_uid) || record.board_uid <= 0 || !isGameType(record.type)) return null
  if (typeof record.difficulty !== 'string' || typeof record.date !== 'number' || !Number.isFinite(record.date)
    || typeof record.time !== 'number' || !Number.isFinite(record.time) || record.date < 0 || record.time < 0) return null
  return {
    boardUid: record.board_uid,
    type: record.type,
    difficulty: record.difficulty,
    completedAt: record.date * 1000,
    timeMs: Math.max(0, record.time * 1000),
    raw: record,
  }
}

function seconds(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null
  return Math.floor(value)
}

function timestampMs(value: unknown): number | null {
  const epochSeconds = seconds(value)
  return epochSeconds === null || epochSeconds > Number.MAX_SAFE_INTEGER / 1000 ? null : epochSeconds * 1000
}

function numericId(value: unknown, key: string): number {
  if (!isRecord(value) || !isSafeInt(value[key])) return Number.NaN
  return value[key]
}

function isSafeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value)
}

function byNumeric(key: string) {
  return (left: unknown, right: unknown) => numericId(left, key) - numericId(right, key)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
