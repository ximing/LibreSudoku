import { emptyPreserved, type LocalRecord, type PreservedCloud } from '../api/payload.ts'
import { configuredServerUrl, createDeviceKey, normalizeServerUrl } from '../api/codec.ts'
import { mergePendingScore, type PendingScore, type Session, type StatsSummary, type User } from '../api/types.ts'
import { epochDay } from '../engine/daily.ts'
import type { HistoryFrame, PlayState, PlayStatus } from '../engine/game.ts'
import { isValidComplete } from '../engine/solver.ts'
import { geometryOf, isDifficulty, isGameType, type Difficulty, type GameType, type StoredDifficulty } from '../engine/types.ts'

export const STORAGE_KEY = 'libresudoku.v1'

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export interface Preferences {
  theme: 'light' | 'dark' | 'amoled'
  sound: boolean
  mistakesLimited: boolean
  showTimer: boolean
  highlightSame: boolean
  showRemaining: boolean
  inputMethod: 'cell' | 'digit'
  mistakeHighlight: 'off' | 'conflict' | 'solution'
  resetTimer: boolean
  lastType: GameType
  lastDifficulty: Difficulty
}

export interface Library {
  preferences: Preferences
  deviceKey: string
  serverUrl: string
  session: Session | null
  games: PlayState[]
  rawBoards: Record<string, Record<string, unknown>>
  rawSaved: Record<string, Record<string, unknown>>
  records: LocalRecord[]
  preserved: PreservedCloud
  dailyCompleted: string[]
  dailyEntry: { dateIso: string; boardUid: number } | null
  syncRevision: number
  dirty: boolean
  submittedScoreIds: number[]
  pendingScores: PendingScore[]
  scoreOwnerId: string | null
  nextUid: number
  activeGameId: string | null
}

export function defaultPreferences(): Preferences {
  return {
    theme: 'light',
    sound: false,
    mistakesLimited: false,
    showTimer: true,
    highlightSame: true,
    showRemaining: true,
    inputMethod: 'digit',
    mistakeHighlight: 'conflict',
    resetTimer: true,
    lastType: 'Default9x9',
    lastDifficulty: 'Moderate',
  }
}

export function emptyLibrary(): Library {
  return {
    preferences: defaultPreferences(),
    deviceKey: createDeviceKey(),
    serverUrl: configuredServerUrl(),
    session: null,
    games: [],
    rawBoards: {},
    rawSaved: {},
    records: [],
    preserved: emptyPreserved(),
    dailyCompleted: [],
    dailyEntry: null,
    syncRevision: 0,
    dirty: false,
    submittedScoreIds: [],
    pendingScores: [],
    scoreOwnerId: null,
    nextUid: 1,
    activeGameId: null,
  }
}

export function loadLibrary(storage: StorageLike): Library {
  try {
    const text = storage.getItem(STORAGE_KEY)
    if (!text) return emptyLibrary()
    return parseLibrary(JSON.parse(text) as unknown)
  } catch {
    return emptyLibrary()
  }
}

export function saveLibrary(storage: StorageLike, library: Library): boolean {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, ...library }))
    return true
  } catch {
    return false
  }
}

export function parseLibrary(value: unknown): Library {
  const fresh = emptyLibrary()
  if (!isRecord(value) || value.version !== 1) return fresh
  const serverUrl = typeof value.serverUrl === 'string' ? normalizeServerUrl(value.serverUrl) ?? fresh.serverUrl : fresh.serverUrl
  const deviceKey = typeof value.deviceKey === 'string' && value.deviceKey.length >= 16 ? value.deviceKey : fresh.deviceKey
  const session = parseSession(value.session, serverUrl)
  const candidates = Array.isArray(value.games) ? value.games.flatMap((game) => {
    const parsed = parseGame(game)
    return parsed ? [parsed] : []
  }) : []
  const gameIds = new Set<string>()
  const gameUids = new Set<number>()
  const games = candidates.filter((game) => {
    if (gameIds.has(game.id) || gameUids.has(game.uid)) return false
    gameIds.add(game.id)
    gameUids.add(game.uid)
    return true
  })
  const records = Array.isArray(value.records) ? value.records.flatMap((record) => {
    const parsed = parseRecord(record)
    return parsed ? [parsed] : []
  }) : []
  const requestedNextUid = isSafeInt(value.nextUid) && value.nextUid >= 1 ? value.nextUid : 1
  const nextUid = [...games.map((game) => game.uid), ...records.map((record) => record.boardUid)]
    .reduce((highest, uid) => Math.max(highest, uid + 1), requestedNextUid)
  return {
    preferences: parsePreferences(value.preferences),
    deviceKey,
    serverUrl,
    session,
    games,
    rawBoards: parseRawMap(value.rawBoards, gameIds),
    rawSaved: parseRawMap(value.rawSaved, gameIds),
    records,
    preserved: parsePreserved(value.preserved),
    dailyCompleted: Array.isArray(value.dailyCompleted) ? value.dailyCompleted.filter((date): date is string => typeof date === 'string' && epochDay(date) !== null) : [],
    dailyEntry: parseDailyEntry(value.dailyEntry),
    syncRevision: isSafeInt(value.syncRevision) && value.syncRevision >= 0 ? value.syncRevision : 0,
    dirty: value.dirty === true,
    submittedScoreIds: Array.isArray(value.submittedScoreIds) ? value.submittedScoreIds.filter((id): id is number => Number.isSafeInteger(id)) : [],
    pendingScores: parsePending(value.pendingScores),
    scoreOwnerId: typeof value.scoreOwnerId === 'string' && value.scoreOwnerId ? value.scoreOwnerId : null,
    nextUid,
    activeGameId: typeof value.activeGameId === 'string' && gameIds.has(value.activeGameId) ? value.activeGameId : null,
  }
}

function parsePreferences(value: unknown): Preferences {
  const defaults = defaultPreferences()
  if (!isRecord(value)) return defaults
  return {
    theme: value.theme === 'dark' || value.theme === 'amoled' ? value.theme : 'light',
    sound: value.sound === true,
    mistakesLimited: value.mistakesLimited === true,
    showTimer: value.showTimer !== false,
    highlightSame: value.highlightSame !== false,
    showRemaining: value.showRemaining !== false,
    inputMethod: value.inputMethod === 'cell' ? 'cell' : 'digit',
    mistakeHighlight: value.mistakeHighlight === 'off' || value.mistakeHighlight === 'solution' ? value.mistakeHighlight : 'conflict',
    resetTimer: value.resetTimer !== false,
    lastType: isGameType(value.lastType) ? value.lastType : 'Default9x9',
    lastDifficulty: isDifficulty(value.lastDifficulty) ? value.lastDifficulty : 'Moderate',
  }
}

function parseSession(value: unknown, serverUrl: string): Session | null {
  if (!isRecord(value) || typeof value.accessToken !== 'string' || !value.accessToken || typeof value.refreshToken !== 'string' || !value.refreshToken) return null
  if (value.baseUrl !== serverUrl || typeof value.expiresAt !== 'number' || !Number.isFinite(value.expiresAt)) return null
  const user = parseUser(value.user)
  if (!user) return null
  return {
    accessToken: value.accessToken,
    refreshToken: value.refreshToken,
    expiresInSec: typeof value.expiresInSec === 'number' ? value.expiresInSec : 900,
    expiresAt: value.expiresAt,
    baseUrl: serverUrl,
    user,
  }
}

function parseUser(value: unknown): User | null {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.displayName !== 'string' || typeof value.isGuest !== 'boolean') return null
  return {
    id: value.id,
    username: typeof value.username === 'string' ? value.username : null,
    displayName: value.displayName,
    avatarSeed: isSafeInt(value.avatarSeed) && value.avatarSeed >= 0 ? value.avatarSeed : 0,
    isGuest: value.isGuest,
    createdAt: typeof value.createdAt === 'string' ? value.createdAt : '',
    oidcLinked: value.oidcLinked === true,
    hasPassword: value.hasPassword === true,
  }
}

function parseGame(value: unknown): PlayState | null {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id || !isSafeInt(value.uid) || value.uid <= 0 || !isGameType(value.type)) return null
  const geometry = geometryOf(value.type)
  const cellCount = geometry.size * geometry.size
  const givens = numberGrid(value.givens, cellCount, geometry.size)
  const solution = numberGrid(value.solution, cellCount, geometry.size)
  const values = numberGrid(value.values, cellCount, geometry.size)
  if (!givens || !solution || !values || !isValidComplete(solution, geometry)) return null
  if (givens.some((digit, index) => digit !== 0 && digit !== solution[index])) return null
  const status = parseStatus(value.status)
  if (!status || (status === 'won' && values.some((digit, index) => digit !== solution[index]))) return null
  const difficulty = parseDifficulty(value.difficulty)
  const dailyDate = typeof value.dailyDate === 'string' && epochDay(value.dailyDate) !== null ? value.dailyDate : undefined
  return {
    id: value.id,
    uid: value.uid,
    type: value.type,
    difficulty,
    givens,
    solution,
    values: values.map((digit, index) => (givens[index] ? givens[index]! : digit)),
    notes: numberGrid(value.notes, cellCount, (1 << (geometry.size + 1)) - 1) ?? Array.from({ length: cellCount }, () => 0),
    selected: isSafeInt(value.selected) && value.selected >= 0 && value.selected < cellCount ? value.selected : null,
    notesMode: value.notesMode === true,
    elapsedMs: nonNegative(value.elapsedMs),
    mistakes: nonNegative(value.mistakes),
    hintsUsed: nonNegative(value.hintsUsed),
    notesTaken: nonNegative(value.notesTaken),
    status,
    undo: parseHistory(value.undo, cellCount, geometry.size),
    redo: parseHistory(value.redo, cellCount, geometry.size),
    revealSolution: value.revealSolution === true && status !== 'playing' && status !== 'paused',
    dailyDate,
    startedAt: finiteTimestamp(value.startedAt) ?? Date.now(),
    updatedAt: finiteTimestamp(value.updatedAt) ?? Date.now(),
    finishedAt: finiteTimestamp(value.finishedAt) ?? undefined,
    scoreSubmitted: value.scoreSubmitted === true,
  }
}

function parseRecord(value: unknown): LocalRecord | null {
  if (!isRecord(value) || !isSafeInt(value.boardUid) || value.boardUid <= 0 || !isGameType(value.type) || typeof value.difficulty !== 'string') return null
  if (typeof value.completedAt !== 'number' || !Number.isFinite(value.completedAt) || typeof value.timeMs !== 'number' || !Number.isFinite(value.timeMs)) return null
  return {
    boardUid: value.boardUid,
    type: value.type as GameType,
    difficulty: value.difficulty,
    completedAt: value.completedAt,
    timeMs: Math.max(0, value.timeMs),
    mistakes: nonNegative(value.mistakes),
    hintsUsed: nonNegative(value.hintsUsed),
    dailyDate: typeof value.dailyDate === 'string' && epochDay(value.dailyDate) !== null ? value.dailyDate : undefined,
    raw: isRecord(value.raw) ? value.raw : undefined,
  }
}

function parseHistory(value: unknown, cellCount: number, size: number): HistoryFrame[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((frame) => {
    if (!isRecord(frame)) return []
    const values = numberGrid(frame.values, cellCount, size)
    const notes = numberGrid(frame.notes, cellCount, (1 << (size + 1)) - 1)
    return values && notes ? [{ values, notes }] : []
  }).slice(-200)
}

function parsePreserved(value: unknown): PreservedCloud {
  if (!isRecord(value)) return emptyPreserved()
  return {
    folders: Array.isArray(value.folders) ? value.folders : [],
    boards: Array.isArray(value.boards) ? value.boards : [],
    savedGames: Array.isArray(value.savedGames) ? value.savedGames : [],
    records: Array.isArray(value.records) ? value.records : [],
  }
}

function parseRawMap(value: unknown, ids: Set<string>): Record<string, Record<string, unknown>> {
  if (!isRecord(value)) return {}
  const map: Record<string, Record<string, unknown>> = {}
  for (const [key, item] of Object.entries(value)) {
    if (ids.has(key) && isRecord(item)) map[key] = item
  }
  return map
}

function parseDailyEntry(value: unknown): { dateIso: string; boardUid: number } | null {
  if (!isRecord(value) || typeof value.dateIso !== 'string' || epochDay(value.dateIso) === null || !isSafeInt(value.boardUid) || value.boardUid <= 0) return null
  return { dateIso: value.dateIso, boardUid: value.boardUid }
}

function parsePending(value: unknown): PendingScore[] {
  if (!Array.isArray(value)) return []
  const parsed = value.flatMap((item): PendingScore[] => {
    if (!isRecord(item) || typeof item.ownerId !== 'string' || item.ownerId.length === 0) return []
    if (typeof item.boardHash !== 'string' || !item.boardHash.trim() || item.boardHash.length > 128) return []
    if (!isGameType(item.gameType) || typeof item.difficulty !== 'string' || !item.difficulty.trim() || item.difficulty.length > 32) return []
    if (typeof item.durationMs !== 'number' || !Number.isFinite(item.durationMs) || item.durationMs < 0 || item.durationMs > Number.MAX_SAFE_INTEGER) return []
    if (typeof item.isDaily !== 'boolean') return []
    const dailyDate = typeof item.dailyDate === 'string' && epochDay(item.dailyDate) !== null ? item.dailyDate : undefined
    if (item.isDaily && !dailyDate) return []
    const mistakes = nonNegative(item.mistakes)
    const hintsUsed = nonNegative(item.hintsUsed)
    if (mistakes > 2147483647 || hintsUsed > 2147483647) return []
    const score: PendingScore = {
      ownerId: item.ownerId,
      boardHash: item.boardHash,
      gameType: item.gameType,
      difficulty: item.difficulty,
      durationMs: item.durationMs,
      mistakes,
      hintsUsed,
      isDaily: item.isDaily,
      ...(item.isDaily ? { dailyDate } : {}),
    }
    const stats = parseStats(item.statsSummary)
    if (stats) score.statsSummary = stats
    return [score]
  })
  return parsed.reduce<PendingScore[]>((scores, score) => mergePendingScore(scores, score), [])
}

function parseStats(value: unknown): StatsSummary | undefined {
  if (!isRecord(value)) return undefined
  const gamesCompleted = nonNegative(value.gamesCompleted)
  const currentStreak = nonNegative(value.currentStreak)
  const dailyStreak = nonNegative(value.dailyStreak)
  if (gamesCompleted > 2147483647 || currentStreak > 2147483647 || dailyStreak > 2147483647 || nonNegative(value.bestStreak) > 2147483647) return undefined
  return {
    gamesCompleted,
    currentStreak,
    bestStreak: Math.max(nonNegative(value.bestStreak), currentStreak),
    dailyStreak,
  }
}

function parseStatus(value: unknown): PlayStatus | null {
  if (value === 'playing' || value === 'paused' || value === 'won' || value === 'gaveUp' || value === 'mistakeLimit') return value
  return null
}

function parseDifficulty(value: unknown): StoredDifficulty {
  if (value === 'Easy' || value === 'Moderate' || value === 'Hard' || value === 'Challenge' || value === 'Custom') return value
  return 'Custom'
}

function numberGrid(value: unknown, length: number, max: number): number[] | null {
  if (!Array.isArray(value) || value.length !== length) return null
  const numbers: number[] = []
  for (const item of value) {
    if (typeof item !== 'number' || !Number.isInteger(item) || item < 0 || item > max) return null
    numbers.push(item)
  }
  return numbers
}

function nonNegative(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0
}

function finiteTimestamp(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
}

function isSafeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
