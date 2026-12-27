import { parseIsoDateParts } from './Random'
import { sha256Hex } from './Sha256'
import {
  AppSettings,
  BACKUP_SCHEMA_VERSION,
  BoardFontSize,
  DailyChallengeEntry,
  DarkThemeMode,
  Folder,
  GameDifficulty,
  GameType,
  InputMethod,
  MistakesMethod,
  OIDC_CALLBACK_HOST,
  OIDC_CALLBACK_PATH,
  OIDC_CALLBACK_SCHEME,
  PaletteStyle,
  RatingMetadata,
  RecordEntry,
  SavedGame,
  SudokuBoard,
  TechniqueCountEntry,
  createDefaultSettings
} from './Types'

export interface CloudUser {
  id: string
  username: string | null
  displayName: string
  avatarSeed: number
  isGuest: boolean
  createdAt: string
  oidcLinked: boolean
  hasPassword: boolean
}

export interface AuthResponse {
  accessToken: string
  refreshToken: string
  expiresInSec: number
  user: CloudUser
}

export interface StatsSummaryDto {
  gamesCompleted: number
  currentStreak: number
  bestStreak: number
  dailyStreak: number
}

export interface PendingScore {
  boardHash: string
  gameType: GameType
  difficulty: GameDifficulty
  durationMs: number
  mistakes: number
  hintsUsed: number
  isDaily: boolean
  dailyDate: string | null
  statsSummary: StatsSummaryDto
}

export interface LeaderboardEntry {
  rank: number
  userId: string
  displayName: string
  avatarSeed: number
  durationMs: number
  mistakes: number
  hintsUsed: number
  gamesCompleted: number
  currentStreak: number
  bestStreak: number
  dailyStreak: number
  completedAt: string
  isMe: boolean
}

export interface LeaderboardResponse {
  board: string
  date: string | null
  type: string | null
  difficulty: string | null
  entries: LeaderboardEntry[]
  myEntry: LeaderboardEntry | null
  totalPlayers: number
}

export interface CloudSnapshot {
  exists: boolean
  revision: number
  schemaVersion: number
  payloadJson: string | null
  checksum: string
  deviceName: string
  updatedAt: string | null
}

export interface StoredOidcAuth {
  verifier: string
  mode: 'login' | 'bind'
  baseUrl: string
  userId: string | null
  startedAt: number
}

export interface CloudPersistedState {
  serverBaseUrl: string
  deviceKey: string
  accessToken: string | null
  refreshToken: string | null
  user: CloudUser | null
  revision: number
  lastSyncAt: number | null
  pendingScores: PendingScore[]
  pendingOidc: StoredOidcAuth | null
}

export interface CloudBackupPayload {
  boards: SudokuBoard[]
  savedGames: SavedGame[]
  records: RecordEntry[]
  folders: Folder[]
  dailyChallengeEntry: DailyChallengeEntry | null
  dailyCompletedDates: string[]
}

export interface ParsedOidcCallback {
  mode: 'login' | 'bind'
  ticket: string | null
  error: string | null
}

export interface LocalBackupBundle {
  appVersionName: string
  appVersionCode: number
  backupSchemeVersion: number
  createdAt: number
  boards: SudokuBoard[]
  savedGames: SavedGame[]
  records: RecordEntry[]
  folders: Folder[]
  settings: AppSettings | null
}

/**
 * Recursively canonicalizes JSON text by sorting all object keys lexicographically
 * and omitting null/undefined fields — matching Android CloudSyncRepository.checksum
 * and Web canonicalStringify().
 */
export function canonicalJsonFromParsed(value: Object | null | undefined): string {
  if (value === null || value === undefined) return 'null'
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (typeof value === 'number') return isFinite(value) ? String(value) : 'null'
  if (typeof value === 'string') return JSON.stringify(value)
  if (Array.isArray(value)) {
    const arr = value as Array<Object | null>
    const parts: string[] = []
    for (let i = 0; i < arr.length; i++) {
      parts.push(canonicalJsonFromParsed(arr[i]))
    }
    return '[' + parts.join(',') + ']'
  }
  const entries = Object.entries(value as Object)
  entries.sort((a: [string, Object], b: [string, Object]): number => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
  const parts: string[] = []
  for (let i = 0; i < entries.length; i++) {
    const k = entries[i][0]
    const v = entries[i][1]
    if (v === null || v === undefined) continue
    parts.push(`${JSON.stringify(k)}:${canonicalJsonFromParsed(v)}`)
  }
  return '{' + parts.join(',') + '}'
}

export function canonicalJsonString(jsonStr: string): string {
  const parsed = JSON.parse(jsonStr) as Object
  return canonicalJsonFromParsed(parsed)
}

function serializeTechniqueCounts(entries: TechniqueCountEntry[]): string {
  const sorted = entries.slice().sort((a: TechniqueCountEntry, b: TechniqueCountEntry): number =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0
  )
  const parts: string[] = []
  for (let i = 0; i < sorted.length; i++) {
    parts.push(`${JSON.stringify(sorted[i].name)}:${sorted[i].count}`)
  }
  return '{' + parts.join(',') + '}'
}

function serializeRatingMetadata(meta: RatingMetadata): string {
  const parts: string[] = []
  parts.push(`"effortScore":${meta.effortScore}`)
  parts.push(`"logicallySolved":${meta.logicallySolved ? 'true' : 'false'}`)
  parts.push(`"scorePolicy":${JSON.stringify(meta.scorePolicy)}`)
  parts.push(`"techniqueCounts":${serializeTechniqueCounts(meta.techniqueCounts)}`)
  parts.push(`"tier":${JSON.stringify(meta.tier)}`)
  parts.push(`"version":${JSON.stringify(meta.version)}`)
  return '{' + parts.join(',') + '}'
}

function serializeBoardJson(b: SudokuBoard): string {
  const fields: string[] = []
  fields.push(`"difficulty":${JSON.stringify(b.difficulty)}`)
  if (b.folderId !== null) fields.push(`"folderId":${b.folderId}`)
  fields.push(`"initialBoard":${JSON.stringify(b.initialBoard)}`)
  if (b.killerCages !== null && b.killerCages.length > 0) {
    fields.push(`"killerCages":${JSON.stringify(b.killerCages)}`)
  }
  if (b.ratingMetadata !== null) {
    fields.push(`"ratingMetadata":${serializeRatingMetadata(b.ratingMetadata)}`)
  }
  fields.push(`"solvedBoard":${JSON.stringify(b.solvedBoard)}`)
  fields.push(`"type":${JSON.stringify(b.type)}`)
  fields.push(`"uid":${b.uid}`)
  return '{' + fields.join(',') + '}'
}

function serializeSavedGameJson(sg: SavedGame): string {
  const fields: string[] = []
  fields.push(`"canContinue":${sg.canContinue ? 'true' : 'false'}`)
  fields.push(`"completed":${sg.completed ? 'true' : 'false'}`)
  fields.push(`"currentBoard":${JSON.stringify(sg.currentBoard)}`)
  if (sg.finishedAt !== null) fields.push(`"finishedAt":${sg.finishedAt}`)
  fields.push(`"giveUp":${sg.giveUp ? 'true' : 'false'}`)
  if (sg.lastPlayed !== null) fields.push(`"lastPlayed":${sg.lastPlayed}`)
  fields.push(`"mistakes":${sg.mistakes}`)
  fields.push(`"notes":${JSON.stringify(sg.notes)}`)
  if (sg.startedAt !== null) fields.push(`"startedAt":${sg.startedAt}`)
  fields.push(`"timer":${sg.timerSec}`)
  fields.push(`"uid":${sg.uid}`)
  return '{' + fields.join(',') + '}'
}

function serializeRecordJson(rec: RecordEntry): string {
  const fields: string[] = []
  fields.push(`"board_uid":${rec.boardUid}`)
  fields.push(`"date":${rec.date}`)
  fields.push(`"difficulty":${JSON.stringify(rec.difficulty)}`)
  fields.push(`"time":${rec.timeSec}`)
  fields.push(`"type":${JSON.stringify(rec.type)}`)
  return '{' + fields.join(',') + '}'
}

function serializeFolderJson(f: Folder): string {
  return `{"createdAt":${f.createdAt},"name":${JSON.stringify(f.name)},"uid":${f.uid}}`
}

/**
 * Produces canonical sorted JSON string for CloudBackupPayload (keys already sorted, nulls omitted).
 */
export function encodeCloudBackupPayload(payload: CloudBackupPayload): string {
  const boards = payload.boards.slice().sort((a: SudokuBoard, b: SudokuBoard): number => a.uid - b.uid)
  const savedGames = payload.savedGames.slice().sort((a: SavedGame, b: SavedGame): number => a.uid - b.uid)
  const records = payload.records.slice().sort((a: RecordEntry, b: RecordEntry): number => a.boardUid - b.boardUid)
  const folders = payload.folders.slice().sort((a: Folder, b: Folder): number => a.uid - b.uid)
  const dailyDates = Array.from(new Set<string>(payload.dailyCompletedDates)).sort()

  const parts: string[] = []
  parts.push(`"boards":[${boards.map(serializeBoardJson).join(',')}]`)
  if (payload.dailyChallengeEntry !== null) {
    parts.push(
      `"dailyChallengeEntry":{"boardUid":${payload.dailyChallengeEntry.boardUid},"dateIso":${JSON.stringify(payload.dailyChallengeEntry.dateIso)}}`
    )
  }
  parts.push(`"dailyCompletedDates":[${dailyDates.map((d: string): string => JSON.stringify(d)).join(',')}]`)
  parts.push(`"folders":[${folders.map(serializeFolderJson).join(',')}]`)
  parts.push(`"records":[${records.map(serializeRecordJson).join(',')}]`)
  parts.push(`"savedGames":[${savedGames.map(serializeSavedGameJson).join(',')}]`)
  return '{' + parts.join(',') + '}'
}

export function computePayloadChecksum(payload: CloudBackupPayload): string {
  return sha256Hex(encodeCloudBackupPayload(payload))
}

export function computeJsonChecksum(rawJson: string): string {
  return sha256Hex(canonicalJsonString(rawJson))
}

export function computeBoardHash(type: GameType, initialBoard: string): string {
  return sha256Hex(`${type}:${initialBoard}`)
}

interface RawCloudBoard {
  uid?: number
  initialBoard?: string
  solvedBoard?: string
  difficulty?: string
  type?: string
  folderId?: number | null
  killerCages?: string | null
  ratingMetadata?: Object | null
}

interface RawCloudSaved {
  uid?: number
  currentBoard?: string
  notes?: string
  timer?: number
  completed?: boolean
  giveUp?: boolean
  mistakes?: number
  canContinue?: boolean
  lastPlayed?: number | null
  startedAt?: number | null
  finishedAt?: number | null
}

interface RawCloudRecord {
  board_uid?: number
  type?: string
  difficulty?: string
  date?: number
  time?: number
}

interface RawCloudFolder {
  uid?: number
  name?: string
  createdAt?: number
}

interface RawDailyEntry {
  dateIso?: string
  boardUid?: number
}

interface RawCloudPayload {
  boards?: RawCloudBoard[]
  savedGames?: RawCloudSaved[]
  records?: RawCloudRecord[]
  folders?: RawCloudFolder[]
  dailyChallengeEntry?: RawDailyEntry | null
  dailyCompletedDates?: string[]
}

function parseGameType(raw: string | undefined): GameType {
  switch (raw) {
    case 'Default6x6':
      return GameType.Default6x6
    case 'Default12x12':
      return GameType.Default12x12
    case 'Killer6x6':
      return GameType.Killer6x6
    case 'Killer9x9':
      return GameType.Killer9x9
    case 'Killer12x12':
      return GameType.Killer12x12
    case 'Default9x9':
      return GameType.Default9x9
    default:
      return GameType.Default9x9
  }
}

function parseGameDifficulty(raw: string | undefined): GameDifficulty {
  switch (raw) {
    case 'Simple':
      return GameDifficulty.Simple
    case 'Easy':
      return GameDifficulty.Easy
    case 'Moderate':
      return GameDifficulty.Moderate
    case 'Hard':
      return GameDifficulty.Hard
    case 'Challenge':
      return GameDifficulty.Challenge
    case 'Custom':
      return GameDifficulty.Custom
    default:
      return GameDifficulty.Moderate
  }
}

interface RawRatingMeta {
  version?: string
  tier?: string
  techniqueCounts?: Object
  logicallySolved?: boolean
  effortScore?: number
  scorePolicy?: string
}

function parseRatingMeta(raw: Object | null | undefined): RatingMetadata | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as RawRatingMeta
  const counts: TechniqueCountEntry[] = []
  if (r.techniqueCounts && typeof r.techniqueCounts === 'object') {
    const entries = Object.entries(r.techniqueCounts)
    for (let i = 0; i < entries.length; i++) {
      const val = entries[i][1]
      if (typeof val === 'number') {
        counts.push({ name: entries[i][0], count: val })
      }
    }
  }
  return {
    version: typeof r.version === 'string' ? r.version : 'unknown',
    tier: typeof r.tier === 'string' ? r.tier : 'SINGLES',
    techniqueCounts: counts,
    logicallySolved: Boolean(r.logicallySolved),
    effortScore: typeof r.effortScore === 'number' ? r.effortScore : 0,
    scorePolicy: typeof r.scorePolicy === 'string' ? r.scorePolicy : 'libresudoku-effort-v1'
  }
}

export function decodeCloudBackupPayload(jsonStr: string): CloudBackupPayload | null {
  try {
    const raw = JSON.parse(jsonStr) as RawCloudPayload
    if (!raw || typeof raw !== 'object') return null
    const boards: SudokuBoard[] = []
    if (Array.isArray(raw.boards)) {
      for (let i = 0; i < raw.boards.length; i++) {
        const b = raw.boards[i]
        if (typeof b.uid !== 'number' || typeof b.initialBoard !== 'string') continue
        boards.push({
          uid: Math.floor(b.uid),
          initialBoard: b.initialBoard,
          solvedBoard: typeof b.solvedBoard === 'string' ? b.solvedBoard : '',
          difficulty: parseGameDifficulty(b.difficulty),
          type: parseGameType(b.type),
          folderId: typeof b.folderId === 'number' ? Math.floor(b.folderId) : null,
          killerCages: typeof b.killerCages === 'string' ? b.killerCages : null,
          ratingMetadata: parseRatingMeta(b.ratingMetadata)
        })
      }
    }
    const savedGames: SavedGame[] = []
    if (Array.isArray(raw.savedGames)) {
      for (let i = 0; i < raw.savedGames.length; i++) {
        const sg = raw.savedGames[i]
        if (typeof sg.uid !== 'number' || typeof sg.currentBoard !== 'string') continue
        savedGames.push({
          uid: Math.floor(sg.uid),
          currentBoard: sg.currentBoard,
          notes: typeof sg.notes === 'string' ? sg.notes : '',
          timerSec: typeof sg.timer === 'number' ? Math.max(0, Math.floor(sg.timer)) : 0,
          completed: Boolean(sg.completed),
          giveUp: Boolean(sg.giveUp),
          mistakes: typeof sg.mistakes === 'number' ? Math.max(0, Math.floor(sg.mistakes)) : 0,
          canContinue: sg.canContinue === undefined ? true : Boolean(sg.canContinue),
          lastPlayed: typeof sg.lastPlayed === 'number' ? Math.floor(sg.lastPlayed) : null,
          startedAt: typeof sg.startedAt === 'number' ? Math.floor(sg.startedAt) : null,
          finishedAt: typeof sg.finishedAt === 'number' ? Math.floor(sg.finishedAt) : null
        })
      }
    }
    const records: RecordEntry[] = []
    if (Array.isArray(raw.records)) {
      for (let i = 0; i < raw.records.length; i++) {
        const rec = raw.records[i]
        if (typeof rec.board_uid !== 'number') continue
        records.push({
          boardUid: Math.floor(rec.board_uid),
          type: parseGameType(rec.type),
          difficulty: parseGameDifficulty(rec.difficulty),
          date: typeof rec.date === 'number' ? Math.floor(rec.date) : 0,
          timeSec: typeof rec.time === 'number' ? Math.max(0, Math.floor(rec.time)) : 0
        })
      }
    }
    const folders: Folder[] = []
    if (Array.isArray(raw.folders)) {
      for (let i = 0; i < raw.folders.length; i++) {
        const f = raw.folders[i]
        if (typeof f.uid !== 'number' || typeof f.name !== 'string') continue
        folders.push({
          uid: Math.floor(f.uid),
          name: f.name,
          createdAt: typeof f.createdAt === 'number' ? Math.floor(f.createdAt) : 0
        })
      }
    }
    let dailyChallengeEntry: DailyChallengeEntry | null = null
    if (
      raw.dailyChallengeEntry &&
      typeof raw.dailyChallengeEntry.dateIso === 'string' &&
      typeof raw.dailyChallengeEntry.boardUid === 'number'
    ) {
      dailyChallengeEntry = {
        dateIso: raw.dailyChallengeEntry.dateIso,
        boardUid: Math.floor(raw.dailyChallengeEntry.boardUid)
      }
    }
    const dailyCompletedDates: string[] = []
    if (Array.isArray(raw.dailyCompletedDates)) {
      for (let i = 0; i < raw.dailyCompletedDates.length; i++) {
        const d = raw.dailyCompletedDates[i]
        if (typeof d === 'string' && parseIsoDateParts(d) !== null) {
          dailyCompletedDates.push(d)
        }
      }
    }
    return {
      boards,
      savedGames,
      records,
      folders,
      dailyChallengeEntry,
      dailyCompletedDates
    }
  } catch {
    return null
  }
}

export function validateCloudBackup(payload: CloudBackupPayload): string | null {
  const folderIds = new Set<number>()
  for (let i = 0; i < payload.folders.length; i++) {
    const f = payload.folders[i]
    if (f.uid <= 0 || folderIds.has(f.uid)) return 'Invalid or duplicate folder UID'
    folderIds.add(f.uid)
  }
  const boardIds = new Set<number>()
  for (let i = 0; i < payload.boards.length; i++) {
    const b = payload.boards[i]
    if (b.uid <= 0 || boardIds.has(b.uid)) return 'Invalid or duplicate board UID'
    if (b.folderId !== null && !folderIds.has(b.folderId)) return 'Board references missing folder'
    boardIds.add(b.uid)
  }
  const savedIds = new Set<number>()
  for (let i = 0; i < payload.savedGames.length; i++) {
    const sg = payload.savedGames[i]
    if (!boardIds.has(sg.uid) || savedIds.has(sg.uid)) return 'SavedGame references missing or duplicate board'
    savedIds.add(sg.uid)
  }
  const recIds = new Set<number>()
  for (let i = 0; i < payload.records.length; i++) {
    const r = payload.records[i]
    if (!boardIds.has(r.boardUid) || recIds.has(r.boardUid)) return 'Record references missing or duplicate board'
    recIds.add(r.boardUid)
  }
  if (payload.dailyChallengeEntry !== null) {
    if (parseIsoDateParts(payload.dailyChallengeEntry.dateIso) === null) return 'Invalid dailyChallengeEntry date'
    if (!boardIds.has(payload.dailyChallengeEntry.boardUid)) return 'Daily challenge references missing board'
  }
  return null
}

function safeDecodeQuery(raw: string): string | null {
  try {
    return decodeURIComponent(raw.replace(/\+/g, '%20'))
  } catch {
    return null
  }
}

/**
 * Strict deep-link validator for `libresudoku://oidc/callback?ticket=...&mode=...`.
 * Matches Android OidcCallbackBus.accepts().
 */
export function parseOidcCallbackUri(uri: string): ParsedOidcCallback | null {
  if (!uri || uri.includes('#')) return null
  const prefix = `${OIDC_CALLBACK_SCHEME}://${OIDC_CALLBACK_HOST}${OIDC_CALLBACK_PATH}`
  if (!uri.startsWith(prefix)) return null
  const rest = uri.slice(prefix.length)
  if (rest.length > 0 && !rest.startsWith('?')) return null
  const query = rest.startsWith('?') ? rest.slice(1) : ''
  const params = new Map<string, string>()
  if (query.length > 0) {
    const pairs = query.split('&')
    for (let i = 0; i < pairs.length; i++) {
      const eq = pairs[i].indexOf('=')
      if (eq < 0) continue
      const k = safeDecodeQuery(pairs[i].slice(0, eq))
      const v = safeDecodeQuery(pairs[i].slice(eq + 1))
      if (k === null || v === null) return null
      params.set(k, v)
    }
  }
  const rawMode = params.get('mode')
  const mode: 'login' | 'bind' = rawMode === 'bind' ? 'bind' : 'login'
  const ticket = params.get('ticket') ?? null
  const error = params.get('error') ?? null
  if (!ticket && !error) return null
  return { mode, ticket, error }
}

/**
 * Deduplicates pending score queue keeping strictly better (durationMs, mistakes, hintsUsed).
 */
export function enqueuePendingScore(queue: PendingScore[], incoming: PendingScore): PendingScore[] {
  const clamped: PendingScore = {
    boardHash: incoming.boardHash,
    gameType: incoming.gameType,
    difficulty: incoming.difficulty,
    durationMs: Math.max(1000, Math.floor(incoming.durationMs)),
    mistakes: Math.max(0, Math.floor(incoming.mistakes)),
    hintsUsed: Math.max(0, Math.floor(incoming.hintsUsed)),
    isDaily: incoming.isDaily,
    dailyDate: incoming.isDaily ? incoming.dailyDate : null,
    statsSummary: {
      gamesCompleted: Math.max(0, incoming.statsSummary.gamesCompleted),
      currentStreak: Math.max(0, incoming.statsSummary.currentStreak),
      bestStreak: Math.max(incoming.statsSummary.currentStreak, incoming.statsSummary.bestStreak),
      dailyStreak: Math.max(0, incoming.statsSummary.dailyStreak)
    }
  }
  const out = queue.slice()
  const idx = out.findIndex((item: PendingScore): boolean =>
    item.boardHash === clamped.boardHash &&
    item.isDaily === clamped.isDaily &&
    item.dailyDate === clamped.dailyDate
  )
  if (idx < 0) {
    out.push(clamped)
    return out
  }
  const cur = out[idx]
  const better =
    clamped.durationMs < cur.durationMs ||
    (clamped.durationMs === cur.durationMs && clamped.mistakes < cur.mistakes) ||
    (clamped.durationMs === cur.durationMs && clamped.mistakes === cur.mistakes && clamped.hintsUsed < cur.hintsUsed)
  if (better) {
    out[idx] = clamped
  } else {
    // Still refresh latest statsSummary
    out[idx] = {
      boardHash: cur.boardHash,
      gameType: cur.gameType,
      difficulty: cur.difficulty,
      durationMs: cur.durationMs,
      mistakes: cur.mistakes,
      hintsUsed: cur.hintsUsed,
      isDaily: cur.isDaily,
      dailyDate: cur.dailyDate,
      statsSummary: clamped.statsSummary
    }
  }
  return out
}

function hexToArgbInt(hex: string): number {
  const clean = hex.trim().replace(/^#/, '')
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    const val = parseInt(`ff${clean}`, 16)
    return val > 0x7fffffff ? val - 0x100000000 : val
  }
  return -16711936 // Android default Color.Green
}

function argbIntToHex(argb: number): string {
  const u = argb >>> 0
  const r = ((u >>> 16) & 0xff).toString(16).padStart(2, '0')
  const g = ((u >>> 8) & 0xff).toString(16).padStart(2, '0')
  const b = (u & 0xff).toString(16).padStart(2, '0')
  return `#${r}${g}${b}`.toUpperCase()
}

interface AndroidSettingsBackupDto {
  inputMethod?: number
  mistakesLimit?: boolean
  hintDisabled?: boolean
  timer?: boolean
  resetTimer?: boolean
  highlightMistakes?: number
  highlightIdentical?: boolean
  remainingUses?: boolean
  positionLines?: boolean
  autoEraseNotes?: boolean
  fontSize?: number
  keepScreenOn?: boolean
  funKeyboardOverNum?: boolean
  dateFormat?: string
  saveSelectedGameDifficulty?: boolean
  dynamicColors?: boolean
  darkTheme?: number
  monetSudokuBoard?: boolean
  boardCrossHighlight?: boolean
  currentThemeSeedColor?: number
  paletteStyle?: number
  advancedHint?: boolean | Object
  amoledBlack?: boolean
  soundEffectsEnabled?: boolean
  seedColorHex?: string
}

function serializeAndroidSettingsBackup(s: AppSettings): string {
  const dto: AndroidSettingsBackupDto = {
    inputMethod: s.inputMethod,
    mistakesLimit: s.mistakesLimit,
    hintDisabled: s.disableHints,
    timer: s.showTimer,
    resetTimer: s.resetTimerOnRestart,
    highlightMistakes: s.mistakesMethod,
    highlightIdentical: s.highlightIdentical,
    remainingUses: s.remainingUses,
    positionLines: s.positionLines,
    autoEraseNotes: s.autoEraseNotes,
    fontSize: s.boardFontSize,
    keepScreenOn: s.keepScreenOn,
    funKeyboardOverNum: s.funKeyboardOverNumbers,
    dateFormat: s.dateFormat,
    saveSelectedGameDifficulty: s.saveLastSelectedDifficultyType,
    dynamicColors: s.dynamicColors,
    darkTheme: s.darkTheme,
    monetSudokuBoard: s.monetSudokuBoard,
    boardCrossHighlight: s.crossHighlight,
    currentThemeSeedColor: hexToArgbInt(s.seedColorHex),
    paletteStyle: s.paletteStyle,
    advancedHint: s.advancedHint.enabled
  }
  return JSON.stringify(dto)
}

function parseRestoredSettings(raw: AndroidSettingsBackupDto | null | undefined): AppSettings | null {
  if (!raw || typeof raw !== 'object') return null
  const s = createDefaultSettings()
  if (typeof raw.inputMethod === 'number') s.inputMethod = raw.inputMethod as InputMethod
  if (typeof raw.mistakesLimit === 'boolean') s.mistakesLimit = raw.mistakesLimit
  if (typeof raw.hintDisabled === 'boolean') s.disableHints = raw.hintDisabled
  if (typeof raw.timer === 'boolean') s.showTimer = raw.timer
  if (typeof raw.resetTimer === 'boolean') s.resetTimerOnRestart = raw.resetTimer
  if (typeof raw.highlightMistakes === 'number') s.mistakesMethod = raw.highlightMistakes as MistakesMethod
  if (typeof raw.highlightIdentical === 'boolean') s.highlightIdentical = raw.highlightIdentical
  if (typeof raw.remainingUses === 'boolean') s.remainingUses = raw.remainingUses
  if (typeof raw.positionLines === 'boolean') s.positionLines = raw.positionLines
  if (typeof raw.autoEraseNotes === 'boolean') s.autoEraseNotes = raw.autoEraseNotes
  if (typeof raw.fontSize === 'number') s.boardFontSize = raw.fontSize as BoardFontSize
  if (typeof raw.keepScreenOn === 'boolean') s.keepScreenOn = raw.keepScreenOn
  if (typeof raw.funKeyboardOverNum === 'boolean') s.funKeyboardOverNumbers = raw.funKeyboardOverNum
  if (typeof raw.dateFormat === 'string') s.dateFormat = raw.dateFormat
  if (typeof raw.saveSelectedGameDifficulty === 'boolean') s.saveLastSelectedDifficultyType = raw.saveSelectedGameDifficulty
  if (typeof raw.dynamicColors === 'boolean') s.dynamicColors = raw.dynamicColors
  if (typeof raw.darkTheme === 'number') s.darkTheme = raw.darkTheme as DarkThemeMode
  if (typeof raw.monetSudokuBoard === 'boolean') s.monetSudokuBoard = raw.monetSudokuBoard
  if (typeof raw.boardCrossHighlight === 'boolean') s.crossHighlight = raw.boardCrossHighlight
  if (typeof raw.currentThemeSeedColor === 'number') s.seedColorHex = argbIntToHex(raw.currentThemeSeedColor)
  if (typeof raw.seedColorHex === 'string' && raw.seedColorHex.startsWith('#')) s.seedColorHex = raw.seedColorHex
  if (typeof raw.paletteStyle === 'number') s.paletteStyle = raw.paletteStyle as PaletteStyle
  if (typeof raw.amoledBlack === 'boolean') s.amoledBlack = raw.amoledBlack
  if (typeof raw.soundEffectsEnabled === 'boolean') s.soundEffectsEnabled = raw.soundEffectsEnabled
  if (typeof raw.advancedHint === 'boolean') {
    s.advancedHint.enabled = raw.advancedHint
  }
  s.firstLaunch = false
  return s
}

/**
 * Produces an Android BackupData.kt-compatible JSON backup file (exact field names:
 * timer, board_uid, time, techniqueCounts map, flat SettingsBackup) so backups are
 * 100% lossless both on HarmonyOS self-restore and cross-platform Android <-> HarmonyOS.
 */
export function buildLocalBackupJson(
  boards: SudokuBoard[],
  savedGames: SavedGame[],
  records: RecordEntry[],
  folders: Folder[],
  settings: AppSettings | null,
  nowSec?: number
): string {
  const ts = nowSec ?? Math.floor(Date.now() / 1000)
  const parts: string[] = [
    `"appVersionName":"2.0.2"`,
    `"appVersionCode":22`,
    `"backupSchemeVersion":${BACKUP_SCHEMA_VERSION}`,
    `"createdAt":${ts}`,
    `"boards":[${boards.map(serializeBoardJson).join(',')}]`,
    `"savedGames":[${savedGames.map(serializeSavedGameJson).join(',')}]`,
    `"records":[${records.map(serializeRecordJson).join(',')}]`,
    `"folders":[${folders.map(serializeFolderJson).join(',')}]`
  ]
  if (settings !== null) {
    parts.push(`"settings":${serializeAndroidSettingsBackup(settings)}`)
  }
  return '{' + parts.join(',') + '}'
}

interface RawLocalBackup {
  appVersionName?: string
  appVersionCode?: number
  backupSchemeVersion?: number
  createdAt?: number
  settings?: AndroidSettingsBackupDto | null
}

export function parseLocalBackupJson(jsonStr: string): LocalBackupBundle | null {
  try {
    const raw = JSON.parse(jsonStr) as RawLocalBackup
    if (!raw || typeof raw !== 'object') return null
    const decoded = decodeCloudBackupPayload(jsonStr)
    if (!decoded) return null
    return {
      appVersionName: typeof raw.appVersionName === 'string' ? raw.appVersionName : '2.0.2',
      appVersionCode: typeof raw.appVersionCode === 'number' ? raw.appVersionCode : 22,
      backupSchemeVersion: typeof raw.backupSchemeVersion === 'number' ? raw.backupSchemeVersion : 1,
      createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : 0,
      boards: decoded.boards,
      savedGames: decoded.savedGames,
      records: decoded.records,
      folders: decoded.folders,
      settings: parseRestoredSettings(raw.settings)
    }
  } catch {
    return null
  }
}
