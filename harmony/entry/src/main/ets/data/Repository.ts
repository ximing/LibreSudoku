import {
  CloudBackupPayload,
  CloudPersistedState,
  PendingScore,
  computeBoardHash,
  enqueuePendingScore
} from '../core/CloudCodec'
import {
  GeneratedPuzzle,
  calculateDailyStreak,
  generateDailyChallengePaced,
  generatePuzzlePaced,
  solveCustomPuzzle
} from '../core/Generator'
import { computeStatistics } from '../core/GameEngine'
import { decodeBoardValues } from '../core/Codec'
import { todayIsoDate } from '../core/Random'
import { randomHex } from '../core/Sha256'
import {
  AppSettings,
  BoardWithSavedGame,
  DEFAULT_CLOUD_SERVER_URL,
  Folder,
  GameDifficulty,
  GameType,
  RecordEntry,
  SavedGame,
  SudokuBoard,
  createDefaultSettings
} from '../core/Types'

export interface PersistenceDriver {
  loadBoards(): Promise<SudokuBoard[]>
  loadSavedGames(): Promise<SavedGame[]>
  loadRecords(): Promise<RecordEntry[]>
  loadFolders(): Promise<Folder[]>
  saveBoard(board: SudokuBoard): Promise<void>
  deleteBoard(uid: number): Promise<void>
  saveSavedGame(sg: SavedGame): Promise<void>
  deleteSavedGame(uid: number): Promise<void>
  saveRecord(rec: RecordEntry): Promise<void>
  deleteRecord(boardUid: number): Promise<void>
  saveFolder(folder: Folder): Promise<void>
  deleteFolder(uid: number): Promise<void>
  replaceAllData(
    boards: SudokuBoard[],
    savedGames: SavedGame[],
    records: RecordEntry[],
    folders: Folder[]
  ): Promise<void>
  loadSettings(): Promise<AppSettings | null>
  saveSettings(settings: AppSettings): Promise<void>
  loadCloudState(): Promise<CloudPersistedState | null>
  saveCloudState(state: CloudPersistedState): Promise<void>
}

export class MemoryPersistenceDriver implements PersistenceDriver {
  boards: SudokuBoard[] = []
  savedGames: SavedGame[] = []
  records: RecordEntry[] = []
  folders: Folder[] = []
  settings: AppSettings | null = null
  cloudState: CloudPersistedState | null = null

  async loadBoards(): Promise<SudokuBoard[]> {
    return this.boards.slice()
  }

  async loadSavedGames(): Promise<SavedGame[]> {
    return this.savedGames.slice()
  }

  async loadRecords(): Promise<RecordEntry[]> {
    return this.records.slice()
  }

  async loadFolders(): Promise<Folder[]> {
    return this.folders.slice()
  }

  async saveBoard(board: SudokuBoard): Promise<void> {
    const idx = this.boards.findIndex((b: SudokuBoard): boolean => b.uid === board.uid)
    if (idx >= 0) this.boards[idx] = board
    else this.boards.push(board)
  }

  async deleteBoard(uid: number): Promise<void> {
    this.boards = this.boards.filter((b: SudokuBoard): boolean => b.uid !== uid)
    this.savedGames = this.savedGames.filter((sg: SavedGame): boolean => sg.uid !== uid)
    this.records = this.records.filter((r: RecordEntry): boolean => r.boardUid !== uid)
  }

  async saveSavedGame(sg: SavedGame): Promise<void> {
    const idx = this.savedGames.findIndex((s: SavedGame): boolean => s.uid === sg.uid)
    if (idx >= 0) this.savedGames[idx] = sg
    else this.savedGames.push(sg)
  }

  async deleteSavedGame(uid: number): Promise<void> {
    this.savedGames = this.savedGames.filter((s: SavedGame): boolean => s.uid !== uid)
  }

  async saveRecord(rec: RecordEntry): Promise<void> {
    const idx = this.records.findIndex((r: RecordEntry): boolean => r.boardUid === rec.boardUid)
    if (idx >= 0) this.records[idx] = rec
    else this.records.push(rec)
  }

  async deleteRecord(boardUid: number): Promise<void> {
    this.records = this.records.filter((r: RecordEntry): boolean => r.boardUid !== boardUid)
  }

  async saveFolder(folder: Folder): Promise<void> {
    const idx = this.folders.findIndex((f: Folder): boolean => f.uid === folder.uid)
    if (idx >= 0) this.folders[idx] = folder
    else this.folders.push(folder)
  }

  async deleteFolder(uid: number): Promise<void> {
    this.folders = this.folders.filter((f: Folder): boolean => f.uid !== uid)
    const removedBoardUids = new Set<number>()
    for (let i = 0; i < this.boards.length; i++) {
      if (this.boards[i].folderId === uid) removedBoardUids.add(this.boards[i].uid)
    }
    this.boards = this.boards.filter((b: SudokuBoard): boolean => b.folderId !== uid)
    this.savedGames = this.savedGames.filter((sg: SavedGame): boolean => !removedBoardUids.has(sg.uid))
    this.records = this.records.filter((r: RecordEntry): boolean => !removedBoardUids.has(r.boardUid))
  }

  async replaceAllData(
    boards: SudokuBoard[],
    savedGames: SavedGame[],
    records: RecordEntry[],
    folders: Folder[]
  ): Promise<void> {
    this.boards = boards.slice()
    this.savedGames = savedGames.slice()
    this.records = records.slice()
    this.folders = folders.slice()
  }

  async loadSettings(): Promise<AppSettings | null> {
    return this.settings
  }

  async saveSettings(settings: AppSettings): Promise<void> {
    this.settings = settings
  }

  async loadCloudState(): Promise<CloudPersistedState | null> {
    return this.cloudState
  }

  async saveCloudState(state: CloudPersistedState): Promise<void> {
    this.cloudState = state
  }
}

export function createDefaultCloudState(): CloudPersistedState {
  return {
    serverBaseUrl: DEFAULT_CLOUD_SERVER_URL,
    deviceKey: randomHex(16),
    accessToken: null,
    refreshToken: null,
    user: null,
    revision: 0,
    lastSyncAt: null,
    pendingScores: [],
    pendingOidc: null
  }
}

/**
 * Central in-memory reactive repository backed by HarmonyOS RelationalStore + Preferences
 * (or MemoryPersistenceDriver in unit tests).
 */
export class SudokuRepository {
  private driver: PersistenceDriver
  boards: SudokuBoard[] = []
  savedGames: SavedGame[] = []
  records: RecordEntry[] = []
  folders: Folder[] = []
  settings: AppSettings = createDefaultSettings()
  cloudState: CloudPersistedState = createDefaultCloudState()
  private initialized: boolean = false
  private initPromise: Promise<void> | null = null
  private writeTail: Promise<void> = Promise.resolve()
  private inWrite: boolean = false
  private latestSaved: Map<number, SavedGame> = new Map()
  private uidCursor: number = 0
  private listeners: Array<() => void> = []

  constructor(driver: PersistenceDriver) {
    this.driver = driver
  }

  subscribe(listener: () => void): () => void {
    this.listeners.push(listener)
    return (): void => {
      this.listeners = this.listeners.filter((fn: () => void): boolean => fn !== listener)
    }
  }

  private emit(): void {
    for (let i = 0; i < this.listeners.length; i++) {
      this.listeners[i]()
    }
  }

  private runWrite<T>(job: () => Promise<T>): Promise<T> {
    if (this.inWrite) return job()
    const run = this.writeTail.then(async (): Promise<T> => {
      this.inWrite = true
      try {
        return await job()
      } finally {
        this.inWrite = false
      }
    })
    this.writeTail = run.then((): void => {}, (): void => {})
    return run
  }

  async init(): Promise<void> {
    if (this.initialized) return
    if (!this.initPromise) this.initPromise = this.runWrite(() => this.initBody())
    await this.initPromise
  }

  private async initBody(): Promise<void> {
    this.boards = await this.driver.loadBoards()
    this.savedGames = await this.driver.loadSavedGames()
    this.records = await this.driver.loadRecords()
    this.folders = await this.driver.loadFolders()
    const loadedSettings = await this.driver.loadSettings()
    if (loadedSettings) {
      this.settings = loadedSettings
    } else {
      await this.driver.saveSettings(this.settings)
    }
    const loadedCloud = await this.driver.loadCloudState()
    if (loadedCloud) {
      this.cloudState = loadedCloud
    } else {
      await this.driver.saveCloudState(this.cloudState)
    }
    this.seedUidCursor()
    this.initialized = true
    this.emit()
  }

  private seedUidCursor(): void {
    let maxId = this.uidCursor
    for (let i = 0; i < this.boards.length; i++) {
      if (this.boards[i].uid > maxId) maxId = this.boards[i].uid
    }
    for (let i = 0; i < this.savedGames.length; i++) {
      if (this.savedGames[i].uid > maxId) maxId = this.savedGames[i].uid
    }
    for (let i = 0; i < this.records.length; i++) {
      if (this.records[i].boardUid > maxId) maxId = this.records[i].boardUid
    }
    const daily = this.settings.dailyChallengeEntry
    if (daily && daily.boardUid > maxId) maxId = daily.boardUid
    this.uidCursor = maxId
  }

  private nextBoardUid(): number {
    this.seedUidCursor()
    this.uidCursor += 1
    return this.uidCursor
  }

  private nextFolderUid(): number {
    let maxId = 0
    for (let i = 0; i < this.folders.length; i++) {
      if (this.folders[i].uid > maxId) maxId = this.folders[i].uid
    }
    return maxId + 1
  }

  getBoardByUid(uid: number): SudokuBoard | null {
    return this.boards.find((b: SudokuBoard): boolean => b.uid === uid) ?? null
  }

  getSavedGameByUid(uid: number): SavedGame | null {
    return this.savedGames.find((sg: SavedGame): boolean => sg.uid === uid) ?? null
  }

  getFolderByUid(uid: number): Folder | null {
    return this.folders.find((f: Folder): boolean => f.uid === uid) ?? null
  }

  /**
   * Returns up to `limit` playable non-folder (or any) saved games ordered by lastPlayed desc.
   */
  getRecentPlayableGames(limit: number = 5, folderOnly: boolean = false): BoardWithSavedGame[] {
    const result: BoardWithSavedGame[] = []
    const sorted = this.savedGames.slice().sort((a: SavedGame, b: SavedGame): number => {
      const ta = a.lastPlayed ?? a.startedAt ?? 0
      const tb = b.lastPlayed ?? b.startedAt ?? 0
      return tb !== ta ? tb - ta : b.uid - a.uid
    })
    for (let i = 0; i < sorted.length && result.length < limit; i++) {
      const sg = sorted[i]
      const board = this.getBoardByUid(sg.uid)
      if (!board) continue
      if (folderOnly && board.folderId === null) continue
      if (!folderOnly && !sg.canContinue) continue
      result.push({ board, savedGame: sg })
    }
    return result
  }

  getAllHistoryGames(): BoardWithSavedGame[] {
    const out: BoardWithSavedGame[] = []
    for (let i = 0; i < this.savedGames.length; i++) {
      const sg = this.savedGames[i]
      const board = this.getBoardByUid(sg.uid)
      if (board) out.push({ board, savedGame: sg })
    }
    return out
  }

  getActiveLobbyGame(): BoardWithSavedGame | null {
    const playable = this.getRecentPlayableGames(10, false)
    for (let i = 0; i < playable.length; i++) {
      const sg = playable[i].savedGame
      if (sg && !sg.completed && sg.canContinue) {
        return playable[i]
      }
    }
    return null
  }

  getBoardsInFolder(folderUid: number): BoardWithSavedGame[] {
    const out: BoardWithSavedGame[] = []
    for (let i = 0; i < this.boards.length; i++) {
      const b = this.boards[i]
      if (b.folderId === folderUid) {
        out.push({ board: b, savedGame: this.getSavedGameByUid(b.uid) })
      }
    }
    return out.sort((a: BoardWithSavedGame, b: BoardWithSavedGame): number => b.board.uid - a.board.uid)
  }

  countBoardsInFolder(folderUid: number): number {
    let count = 0
    for (let i = 0; i < this.boards.length; i++) {
      if (this.boards[i].folderId === folderUid) count++
    }
    return count
  }

  async updateSettings(mutator: (s: AppSettings) => void): Promise<void> {
    mutator(this.settings)
    await this.driver.saveSettings(this.settings)
    this.emit()
  }

  async updateCloudState(mutator: (c: CloudPersistedState) => void): Promise<void> {
    mutator(this.cloudState)
    await this.driver.saveCloudState(this.cloudState)
    this.emit()
  }

  /**
   * Starts a brand new generated game. If an active unfinished game exists,
   * marks it completed=true, canContinue=true (matches Android HomeViewModel).
   */
  async createNewGeneratedGame(
    type: GameType,
    difficulty: GameDifficulty,
    folderId: number | null = null,
    nowSec?: number
  ): Promise<SudokuBoard> {
    const gen = await generatePuzzlePaced(type, difficulty)
    return this.runWrite(() => this.insertGeneratedBoard(gen, difficulty, folderId, nowSec, true))
  }

  /**
   * Batch-generates folder puzzles off the UI watchdog by yielding between attempts.
   */
  async generateBoardsInFolder(
    type: GameType,
    difficulty: GameDifficulty,
    folderId: number,
    count: number,
    onProgress?: (done: number, total: number) => void
  ): Promise<number> {
    const total = Math.max(1, Math.min(100, Math.floor(count)))
    let added = 0
    for (let i = 0; i < total; i++) {
      const gen = await generatePuzzlePaced(type, difficulty)
      await this.runWrite(() => this.insertGeneratedBoard(gen, difficulty, folderId, undefined, false))
      added++
      if (onProgress) onProgress(added, total)
    }
    return added
  }

  private async insertGeneratedBoard(
    gen: GeneratedPuzzle,
    difficulty: GameDifficulty,
    folderId: number | null,
    nowSec: number | undefined,
    archiveActive: boolean
  ): Promise<SudokuBoard> {
    const now = nowSec ?? Math.floor(Date.now() / 1000)
    if (archiveActive && folderId === null) {
      for (let i = 0; i < this.savedGames.length; i++) {
        const sg = this.savedGames[i]
        if (!sg.completed && sg.canContinue) {
          sg.completed = true
          sg.canContinue = true
          this.latestSaved.set(sg.uid, sg)
          await this.driver.saveSavedGame(sg)
        }
      }
    }
    const uid = this.nextBoardUid()
    const board: SudokuBoard = {
      uid,
      initialBoard: gen.initialBoard,
      solvedBoard: gen.solvedBoard,
      difficulty: gen.difficulty,
      type: gen.type,
      folderId,
      killerCages: gen.killerCages,
      ratingMetadata: gen.ratingMetadata
    }
    this.boards.push(board)
    await this.driver.saveBoard(board)

    if (folderId === null) {
      const sg: SavedGame = {
        uid,
        currentBoard: board.initialBoard,
        notes: '',
        timerSec: 0,
        completed: false,
        giveUp: false,
        mistakes: 0,
        canContinue: true,
        lastPlayed: now,
        startedAt: now,
        finishedAt: null
      }
      this.savedGames.push(sg)
      await this.driver.saveSavedGame(sg)
      if (this.settings.saveLastSelectedDifficultyType) {
        this.settings.lastSelectedDifficulty = difficulty
        this.settings.lastSelectedType = gen.type
        await this.driver.saveSettings(this.settings)
      }
    }
    this.emit()
    return board
  }

  /**
   * Starts or resumes today's deterministic 9x9 Daily Challenge.
   */
  async getOrCreateDailyChallenge(isoDate?: string, nowSec?: number): Promise<SudokuBoard> {
    const dateIso = isoDate ?? todayIsoDate()
    const now = nowSec ?? Math.floor(Date.now() / 1000)
    const existing = this.settings.dailyChallengeEntry
    if (existing && existing.dateIso === dateIso) {
      const board = this.getBoardByUid(existing.boardUid)
      if (board) return board
    }
    const gen = await generateDailyChallengePaced(dateIso)
    return this.runWrite(async (): Promise<SudokuBoard> => {
    const existingNow = this.settings.dailyChallengeEntry
    if (existingNow && existingNow.dateIso === dateIso) {
      const already = this.getBoardByUid(existingNow.boardUid)
      if (already) return already
    }
    const uid = this.nextBoardUid()
    const board: SudokuBoard = {
      uid,
      initialBoard: gen.initialBoard,
      solvedBoard: gen.solvedBoard,
      difficulty: gen.difficulty,
      type: GameType.Default9x9,
      folderId: null,
      killerCages: null,
      ratingMetadata: gen.ratingMetadata
    }
    this.boards.push(board)
    await this.driver.saveBoard(board)

    const sg: SavedGame = {
      uid,
      currentBoard: board.initialBoard,
      notes: '',
      timerSec: 0,
      completed: false,
      giveUp: false,
      mistakes: 0,
      canContinue: true,
      lastPlayed: now,
      startedAt: now,
      finishedAt: null
    }
    this.savedGames.push(sg)
    await this.driver.saveSavedGame(sg)

    this.settings.dailyChallengeEntry = { dateIso, boardUid: uid }
    await this.driver.saveSettings(this.settings)
    this.emit()
    return board
    })
  }

  isDailyCompleted(isoDate?: string): boolean {
    const dateIso = isoDate ?? todayIsoDate()
    return this.settings.dailyCompletedDates.includes(dateIso)
  }

  getDailyStreak(isoDate?: string): number {
    return calculateDailyStreak(this.settings.dailyCompletedDates, isoDate ?? todayIsoDate())
  }

  async ensureBoardSolved(uid: number): Promise<SudokuBoard | null> {
    const board = this.getBoardByUid(uid)
    if (!board) return null
    if (board.solvedBoard && board.solvedBoard.length === board.initialBoard.length) {
      return board
    }
    const specValues = decodeBoardValues(board.initialBoard, Math.round(Math.sqrt(board.initialBoard.length)))
    const res = solveCustomPuzzle(specValues, board.type)
    if (res.solvedBoard.length > 0) {
      board.solvedBoard = res.solvedBoard
      await this.driver.saveBoard(board)
      this.emit()
    }
    return board
  }

  async saveGameProgress(sg: SavedGame): Promise<void> {
    this.latestSaved.set(sg.uid, sg)
    return this.runWrite(async (): Promise<void> => {
      if (this.latestSaved.get(sg.uid) !== sg) return
      const idx = this.savedGames.findIndex((item: SavedGame): boolean => item.uid === sg.uid)
      if (idx >= 0) this.savedGames[idx] = sg
      else this.savedGames.push(sg)
      await this.driver.saveSavedGame(sg)
      this.emit()
    })
  }

  /**
   * Records a completed winning game, marks Daily Challenge if matched,
   * and queues a score submission for cloud leaderboards.
   */
  async recordGameWin(
    board: SudokuBoard,
    sg: SavedGame,
    hintsUsed: number,
    nowSec?: number
  ): Promise<PendingScore> {
    this.latestSaved.set(sg.uid, sg)
    return this.runWrite(() => this.recordGameWinBody(board, sg, hintsUsed, nowSec))
  }

  private async recordGameWinBody(
    board: SudokuBoard,
    sg: SavedGame,
    hintsUsed: number,
    nowSec?: number
  ): Promise<PendingScore> {
    const now = nowSec ?? Math.floor(Date.now() / 1000)
    if (this.latestSaved.get(sg.uid) === sg) {
      const idx = this.savedGames.findIndex((item: SavedGame): boolean => item.uid === sg.uid)
      if (idx >= 0) this.savedGames[idx] = sg
      else this.savedGames.push(sg)
      await this.driver.saveSavedGame(sg)
    }

    const rec: RecordEntry = {
      boardUid: board.uid,
      type: board.type,
      difficulty: board.difficulty,
      date: now,
      timeSec: sg.timerSec
    }
    const rIdx = this.records.findIndex((r: RecordEntry): boolean => r.boardUid === board.uid)
    if (rIdx >= 0) this.records[rIdx] = rec
    else this.records.push(rec)
    await this.driver.saveRecord(rec)

    const dailyEntry = this.settings.dailyChallengeEntry
    const isDaily = dailyEntry !== null && dailyEntry.boardUid === board.uid
    const dailyDate = isDaily && dailyEntry ? dailyEntry.dateIso : null
    if (isDaily && dailyDate && !this.settings.dailyCompletedDates.includes(dailyDate)) {
      this.settings.dailyCompletedDates.push(dailyDate)
      this.settings.dailyCompletedDates.sort()
      await this.driver.saveSettings(this.settings)
    }

    const overall = computeStatistics(
      this.boards,
      this.savedGames,
      this.records,
      GameType.Unspecified,
      GameDifficulty.Unspecified
    )
    const dailyStreak = this.getDailyStreak(dailyDate ?? todayIsoDate())
    const pending: PendingScore = {
      boardHash: computeBoardHash(board.type, board.initialBoard),
      gameType: board.type,
      difficulty: board.difficulty,
      durationMs: Math.max(1000, sg.timerSec * 1000),
      mistakes: sg.mistakes,
      hintsUsed,
      isDaily,
      dailyDate,
      statsSummary: {
        gamesCompleted: overall.gamesCompleted,
        currentStreak: overall.currentStreak,
        bestStreak: Math.max(overall.currentStreak, overall.bestStreak),
        dailyStreak
      }
    }
    this.cloudState.pendingScores = enqueuePendingScore(this.cloudState.pendingScores, pending)
    await this.driver.saveCloudState(this.cloudState)
    this.emit()
    return pending
  }

  async createFolder(name: string, nowSec?: number): Promise<Folder> {
    const folder: Folder = {
      uid: this.nextFolderUid(),
      name: name.trim(),
      createdAt: nowSec ?? Math.floor(Date.now() / 1000)
    }
    this.folders.push(folder)
    await this.driver.saveFolder(folder)
    this.emit()
    return folder
  }

  async renameFolder(uid: number, name: string): Promise<void> {
    const f = this.getFolderByUid(uid)
    if (!f) return
    f.name = name.trim()
    await this.driver.saveFolder(f)
    this.emit()
  }

  async deleteFolder(uid: number): Promise<void> {
    return this.runWrite(async (): Promise<void> => {
      const removedBoardUids: number[] = []
      for (let i = 0; i < this.boards.length; i++) {
        if (this.boards[i].folderId === uid) removedBoardUids.push(this.boards[i].uid)
      }
      const removed = new Set<number>(removedBoardUids)
      this.folders = this.folders.filter((f: Folder): boolean => f.uid !== uid)
      this.boards = this.boards.filter((b: SudokuBoard): boolean => b.folderId !== uid)
      this.savedGames = this.savedGames.filter((sg: SavedGame): boolean => !removed.has(sg.uid))
      this.records = this.records.filter((r: RecordEntry): boolean => !removed.has(r.boardUid))
      const daily = this.settings.dailyChallengeEntry
      if (daily && removed.has(daily.boardUid)) {
        this.settings.dailyChallengeEntry = null
        await this.driver.saveSettings(this.settings)
      }
      for (let i = 0; i < removedBoardUids.length; i++) this.latestSaved.delete(removedBoardUids[i])
      await this.driver.deleteFolder(uid)
      this.emit()
    })
  }

  async saveCustomBoard(
    initialBoard: string,
    solvedBoard: string,
    type: GameType,
    difficulty: GameDifficulty,
    folderId: number | null,
    existingUid: number = -1
  ): Promise<SudokuBoard> {
    if (existingUid > 0) {
      const existing = this.getBoardByUid(existingUid)
      if (existing) {
        existing.initialBoard = initialBoard
        existing.solvedBoard = solvedBoard
        existing.difficulty = difficulty
        await this.driver.saveBoard(existing)
        this.emit()
        return existing
      }
    }
    const board: SudokuBoard = {
      uid: this.nextBoardUid(),
      initialBoard,
      solvedBoard,
      difficulty,
      type,
      folderId,
      killerCages: null,
      ratingMetadata: null
    }
    this.boards.push(board)
    await this.driver.saveBoard(board)
    this.emit()
    return board
  }

  async importBoardsToFolder(
    boardStrings: string[],
    difficulty: GameDifficulty,
    folderUid: number
  ): Promise<number> {
    let added = 0
    for (let i = 0; i < boardStrings.length; i++) {
      const board: SudokuBoard = {
        uid: this.nextBoardUid(),
        initialBoard: boardStrings[i],
        solvedBoard: '',
        difficulty,
        type: GameType.Default9x9,
        folderId: folderUid,
        killerCages: null,
        ratingMetadata: null
      }
      this.boards.push(board)
      await this.driver.saveBoard(board)
      added++
    }
    this.emit()
    return added
  }

  async moveBoardsToFolder(boardUids: number[], targetFolderUid: number): Promise<void> {
    const set = new Set<number>(boardUids)
    for (let i = 0; i < this.boards.length; i++) {
      if (set.has(this.boards[i].uid)) {
        this.boards[i].folderId = targetFolderUid
        await this.driver.saveBoard(this.boards[i])
      }
    }
    this.emit()
  }

  async deleteBoards(boardUids: number[]): Promise<void> {
    return this.runWrite(async (): Promise<void> => {
      const set = new Set<number>(boardUids)
      this.boards = this.boards.filter((b: SudokuBoard): boolean => !set.has(b.uid))
      this.savedGames = this.savedGames.filter((sg: SavedGame): boolean => !set.has(sg.uid))
      this.records = this.records.filter((r: RecordEntry): boolean => !set.has(r.boardUid))
      const daily = this.settings.dailyChallengeEntry
      if (daily && set.has(daily.boardUid)) {
        this.settings.dailyChallengeEntry = null
        await this.driver.saveSettings(this.settings)
      }
      for (let i = 0; i < boardUids.length; i++) {
        this.latestSaved.delete(boardUids[i])
        await this.driver.deleteBoard(boardUids[i])
      }
      this.emit()
    })
  }

  async deleteRecord(boardUid: number): Promise<void> {
    this.records = this.records.filter((r: RecordEntry): boolean => r.boardUid !== boardUid)
    await this.driver.deleteRecord(boardUid)
    this.emit()
  }

  async clearAllData(): Promise<void> {
    this.boards = []
    this.savedGames = []
    this.records = []
    this.folders = []
    this.settings.dailyChallengeEntry = null
    this.settings.dailyCompletedDates = []
    this.latestSaved.clear()
    this.uidCursor = 0
    await this.driver.replaceAllData([], [], [], [])
    await this.driver.saveSettings(this.settings)
    this.emit()
  }

  buildCloudPayload(): CloudBackupPayload {
    return {
      boards: this.boards.slice(),
      savedGames: this.savedGames.slice(),
      records: this.records.slice(),
      folders: this.folders.slice(),
      dailyChallengeEntry: this.settings.dailyChallengeEntry,
      dailyCompletedDates: this.settings.dailyCompletedDates.slice()
    }
  }

  async applyRestoredPayload(payload: CloudBackupPayload, restoredSettings?: AppSettings | null): Promise<void> {
    this.boards = payload.boards.slice()
    this.savedGames = payload.savedGames.slice()
    this.records = payload.records.slice()
    this.folders = payload.folders.slice()
    await this.driver.replaceAllData(this.boards, this.savedGames, this.records, this.folders)

    if (restoredSettings) {
      this.settings = restoredSettings
    }
    this.settings.dailyChallengeEntry = payload.dailyChallengeEntry
    this.settings.dailyCompletedDates = payload.dailyCompletedDates.slice()
    this.latestSaved.clear()
    this.seedUidCursor()
    await this.driver.saveSettings(this.settings)
    this.emit()
  }
}
