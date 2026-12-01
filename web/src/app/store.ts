import { consumeOidcCallback, createOidcProof, savePendingOidc } from '../api/oidc.ts'
import { Service } from '@rabjs/react'
import { ApiError, ConflictError, ReauthError, createApi } from '../api/client.ts'
import { normalizeServerUrl, payloadChecksum, sha256Hex } from '../api/codec.ts'
import { buildCloudPayload, gameFields, readCloudPayload, type LocalRecord } from '../api/payload.ts'
import { mergePendingScore, type Leaderboard, type PendingScore, type Snapshot, type StatsSummary } from '../api/types.ts'
import { bestDailyStreak, dailyStreak, difficultyForDate, localIsoDate, seedForDate } from '../engine/daily.ts'
import { boardToString, parsePuzzleText } from '../engine/codec.ts'
import {
  createPlay,
  enterDigit,
  erase,
  giveUp,
  hint,
  isTerminal,
  moveSelection,
  remainingCounts,
  redo,
  restart,
  selectCell,
  setReveal,
  tick,
  toggleNotes,
  togglePause,
  undo,
  type PlayState,
} from '../engine/game.ts'
import { randomSeed } from '../engine/random.ts'
import { GEOMETRIES, MISTAKE_LIMIT, type Difficulty, type GameType } from '../engine/types.ts'
import { analyzeOffThread, cancelPuzzleWork, generateOffThread } from '../puzzle/jobs.ts'
import {
  loadLibrary,
  saveLibrary,
  type Library,
  type Preferences,
  type StorageLike,
} from '../storage/persist.ts'

export type ViewName = 'lobby' | 'game' | 'daily' | 'history' | 'account'

export type DialogState =
  | { kind: 'restart' }
  | { kind: 'giveUp' }
  | { kind: 'delete'; gameId: string }
  | { kind: 'newGame' }
  | { kind: 'import' }
  | null

export interface AppSnapshot extends Library {
  view: ViewName
  dialog: DialogState
  generation: { running: boolean; label: string; error: string | null }
  syncing: boolean
  syncError: string | null
  conflict: Snapshot | null
  notice: string | null
  saveWarning: string | null
  leaderboard: {
    kind: 'daily' | 'classic' | 'streak'
    type: GameType
    difficulty: Difficulty
    date: string
    loading: boolean
    error: string | null
    data: Leaderboard | null
  }
  health: { loading: boolean; status: string | null; error: string | null }
  oidcEnabled: boolean | null
  armedDigit: number | null
  eraseArmed: boolean
}

type Listener = () => void
type AccountContext = { baseUrl: string; userId: string }

export function createStore(storage: StorageLike): AppStore {
  return new AppStore(storage)
}

export class AppStore extends Service {
  private library: Library
  private view: ViewName = 'lobby'
  private dialog: DialogState = null
  private generation = { running: false, label: '', error: null as string | null }
  private generationToken = 0
  private importToken = 0
  private leaderboardToken = 0
  private healthToken = 0
  private oidcToken = 0
  private localVersion = 0
  private syncQueue: Promise<void> = Promise.resolve()
  private flushTasks = new Map<string, Promise<void>>()
  private syncing = false
  private syncError: string | null = null
  private conflict: Snapshot | null = null
  private notice: string | null = null
  private saveWarning: string | null = null
  private leaderboard: AppSnapshot['leaderboard']
  private health: AppSnapshot['health'] = { loading: false, status: null, error: null }
  private oidcEnabled: boolean | null = null
  private armedDigit: number | null = null
  private eraseArmed = false
  private snapshot: AppSnapshot
  private listeners = new Set<Listener>()
  private api: ReturnType<typeof createApi>
  private readonly storage: StorageLike

  constructor(storage: StorageLike) {
    super()
    this.storage = storage
    this.library = loadLibrary(storage)
    this.leaderboard = {
      kind: 'daily',
      type: 'Default9x9',
      difficulty: 'Moderate',
      date: localIsoDate(),
      loading: false,
      error: null,
      data: null,
    }
    this.api = createApi({
      getBase: () => this.library.serverUrl,
      getSession: () => this.library.session,
      setSession: (session) => {
        this.library.session = session
        this.persist()
      },
    })
    this.snapshot = this.render()
  }

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getSnapshot = (): AppSnapshot => this.snapshot

  activeGame(): PlayState | null {
    return this.library.games.find((game) => game.id === this.library.activeGameId) ?? null
  }

  resumableGame(): PlayState | null {
    return this.library.games
      .filter((game) => game.status === 'playing' || game.status === 'paused')
      .sort((left, right) => right.updatedAt - left.updatedAt)[0] ?? null
  }

  stats(today = localIsoDate()): StatsSummary {
    const dates = this.library.records.map((record) => localIsoDate(new Date(record.completedAt)))
    const currentStreak = dailyStreak(dates, today)
    return {
      gamesCompleted: this.library.records.length,
      currentStreak,
      bestStreak: Math.max(bestDailyStreak(dates), currentStreak),
      dailyStreak: dailyStreak(this.library.dailyCompleted, today),
    }
  }

  setView(view: ViewName): void {
    if (this.dialog?.kind === 'import') this.importToken += 1
    this.view = view
    this.dialog = null
    this.publish(false)
    if (view === 'account') {
      void this.loadOidc()
      void this.loadLeaderboard()
    }
  }

  dismissNotice(): void {
    this.notice = null
    this.publish(false)
  }

  setDraft(type: GameType, difficulty: Difficulty): void {
    this.library.preferences = { ...this.library.preferences, lastType: type, lastDifficulty: difficulty }
    this.persist()
  }

  updatePreferences(patch: Partial<Preferences>): void {
    const previous = this.library.preferences.mistakesLimited
    this.library.preferences = { ...this.library.preferences, ...patch }
    this.persist()
    if (!previous && this.library.preferences.mistakesLimited) {
      const game = this.activeGame()
      if (game && (game.status === 'playing' || game.status === 'paused') && game.mistakes >= MISTAKE_LIMIT) {
        this.replaceGame({ ...game, status: 'mistakeLimit', selected: null, finishedAt: game.finishedAt ?? Date.now(), updatedAt: Date.now() })
      }
    }
  }

  continueGame(id?: string): void {
    const game = id ? this.library.games.find((item) => item.id === id) : this.resumableGame()
    if (!game) return
    this.library.activeGameId = game.id
    this.armedDigit = null
    this.eraseArmed = false
    this.view = 'game'
    this.dialog = null
    this.persist()
  }

  requestDelete(gameId: string): void {
    this.dialog = { kind: 'delete', gameId }
    this.publish(false)
  }

  requestNewGame(): void {
    if (this.resumableGame()) {
      this.dialog = { kind: 'newGame' }
      this.publish(false)
      return
    }
    void this.startGame(this.library.preferences.lastType, this.library.preferences.lastDifficulty)
  }

  confirmDialog(): void {
    const dialog = this.dialog
    this.dialog = null
    if (!dialog) return
    if (dialog.kind === 'delete') this.deleteGame(dialog.gameId)
    else if (dialog.kind === 'newGame') void this.startGame(this.library.preferences.lastType, this.library.preferences.lastDifficulty)
    else if (dialog.kind === 'restart') this.mutateActive((game) => restart(game, Date.now(), this.library.preferences.resetTimer))
    else if (dialog.kind === 'giveUp') this.mutateActive((game) => giveUp(game, Date.now()))
    else this.publish(false)
  }

  dismissDialog(): void {
    if (this.dialog?.kind === 'import') this.importToken += 1
    this.dialog = null
    this.publish(false)
  }

  requestRestart(): void {
    const game = this.activeGame()
    if (!game || game.status === 'won') return
    this.dialog = { kind: 'restart' }
    this.publish(false)
  }

  requestGiveUp(): void {
    const game = this.activeGame()
    if (!game || game.status === 'won' || game.status === 'gaveUp' || game.status === 'mistakeLimit') return
    this.dialog = { kind: 'giveUp' }
    this.publish(false)
  }

  openImport(): void {
    this.importToken += 1
    this.dialog = { kind: 'import' }
    this.publish(false)
  }

  cancelGeneration(): void {
    this.generationToken += 1
    cancelPuzzleWork()
    this.generation = { running: false, label: '', error: null }
    this.publish(false)
  }

  async startGame(type: GameType, difficulty: Difficulty, dailyDate?: string): Promise<void> {
    const token = ++this.generationToken
    const seed = dailyDate ? seedForDate(dailyDate) : randomSeed()
    if (seed === null) {
      this.generation = { running: false, label: '', error: 'That date is not a valid daily challenge.' }
      this.publish(false)
      return
    }
    this.generation = { running: true, label: `Composing a ${GEOMETRIES[type].label} ${difficulty.toLowerCase()} puzzle`, error: null }
    this.publish(false)
    try {
      const puzzle = await generateOffThread(type, difficulty, seed)
      if (token !== this.generationToken) return
      this.addGame(createPlay({
        id: crypto.randomUUID(),
        uid: this.takeUid(),
        type,
        difficulty,
        givens: puzzle.puzzle,
        solution: puzzle.solution,
        now: Date.now(),
        dailyDate,
      }))
      this.generation = { running: false, label: '', error: null }
      if (this.view === 'lobby' || this.view === 'daily' || this.view === 'game') this.view = 'game'
      else this.notice = 'The puzzle is ready.'
      this.persist()
    } catch (error) {
      if (token !== this.generationToken) return
      this.generation = { running: false, label: '', error: error instanceof Error ? error.message : 'Could not compose a puzzle.' }
      this.publish(false)
    }
  }

  openDaily(): void {
    const today = localIsoDate()
    const existing = this.library.games.find((game) => game.dailyDate === today)
    if (existing) {
      this.continueGame(existing.id)
      return
    }
    if (this.library.dailyCompleted.includes(today)) {
      this.view = 'daily'
      this.notice = 'Today’s daily challenge is already complete.'
      this.publish(false)
      return
    }
    const difficulty = difficultyForDate(today) ?? 'Moderate'
    this.view = 'daily'
    void this.startGame('Default9x9', difficulty, today)
  }

  async importPuzzle(text: string): Promise<string | null> {
    const token = ++this.importToken
    const parsed = parsePuzzleText(text)
    if ('error' in parsed) return parsed.error
    try {
      const analyzed = await analyzeOffThread(parsed.type, parsed.puzzle, parsed.solution)
      if (token !== this.importToken) return null
      if (!analyzed.unique || !analyzed.solution) return analyzed.error ?? 'The puzzle needs exactly one solution.'
      this.dialog = null
      this.addGame(createPlay({
        id: crypto.randomUUID(),
        uid: this.takeUid(),
        type: parsed.type,
        difficulty: 'Custom',
        givens: parsed.puzzle,
        solution: analyzed.solution,
        now: Date.now(),
      }))
      this.view = 'game'
      this.persist()
      return null
    } catch (error) {
      return error instanceof Error ? error.message : 'Import failed.'
    }
  }

  exportActive(includeSolution: boolean): string | null {
    const game = this.activeGame()
    if (!game) return null
    const payload: Record<string, string> = {
      type: game.type,
      difficulty: game.difficulty,
      puzzle: boardToString(game.givens, '.'),
    }
    if (includeSolution) payload.solution = boardToString(game.solution)
    return JSON.stringify(payload, null, 2)
  }

  select(index: number | null): void {
    const game = this.activeGame()
    if (!game || index === null) {
      this.mutateActive((current) => selectCell(current, index))
      return
    }
    if (game.status === 'paused') {
      this.togglePaused()
      return
    }
    if (isTerminal(game.status)) return
    const prefs = this.library.preferences
    if (prefs.inputMethod === 'digit' && this.eraseArmed) {
      this.mutateActive((current) => erase(selectCell(current, index), Date.now()))
      return
    }
    if (prefs.inputMethod === 'digit' && this.armedDigit) {
      const digit = this.armedDigit
      const counts = remainingCounts(game)
      if (!game.notesMode && (counts[digit - 1] ?? 0) <= 0 && game.values[index] !== digit) return
      this.mutateActive((current) => enterDigit(
        selectCell(current, index),
        digit,
        Date.now(),
        prefs.mistakesLimited,
        prefs.mistakeHighlight,
      ))
      return
    }
    if (game.selected === index) {
      this.mutateActive((current) => selectCell(current, null))
      return
    }
    this.mutateActive((current) => selectCell(current, index))
  }

  move(rowStep: number, colStep: number): void {
    this.mutateActive((game) => moveSelection(game, rowStep, colStep))
  }

  inputDigit(digit: number): void {
    const game = this.activeGame()
    if (!game || isTerminal(game.status)) return
    if (game.status === 'paused') {
      this.togglePaused()
      return
    }
    const prefs = this.library.preferences
    if (prefs.inputMethod === 'digit') {
      this.eraseArmed = false
      this.armedDigit = this.armedDigit === digit ? null : digit
      this.publish(false)
      return
    }
    this.armedDigit = null
    this.eraseArmed = false
    this.mutateActive((current) => enterDigit(current, digit, Date.now(), prefs.mistakesLimited, prefs.mistakeHighlight))
  }

  eraseCell(source: 'control' | 'keyboard' = 'control'): void {
    const game = this.activeGame()
    if (!game || isTerminal(game.status) || game.status === 'paused') return
    if (selectedErasable(game)) {
      this.armedDigit = null
      this.mutateActive((current) => erase(current, Date.now()))
      return
    }
    if (source === 'keyboard' || this.library.preferences.inputMethod !== 'digit') return
    this.armedDigit = null
    this.eraseArmed = !this.eraseArmed
    this.publish(false)
  }

  toggleNoteMode(): void {
    this.mutateActive((game) => toggleNotes(game))
  }

  togglePaused(): void {
    this.mutateActive((game) => togglePause(game, Date.now()))
  }

  undoMove(): void {
    this.mutateActive((game) => undo(game, Date.now()))
  }

  redoMove(): void {
    this.mutateActive((game) => redo(game, Date.now()))
  }

  useHint(): void {
    const prefs = this.library.preferences
    this.mutateActive((game) => hint(game, Date.now(), prefs.mistakesLimited))
  }

  reveal(show: boolean): void {
    this.mutateActive((game) => setReveal(game, show))
  }

  advanceTimer(deltaMs: number): void {
    const game = this.activeGame()
    if (!game) return
    const next = tick(game, deltaMs, Date.now())
    if (next === game) return
    const persist = Math.floor(next.elapsedMs / 1000) !== Math.floor(game.elapsedMs / 1000)
    this.replaceGame(next, persist)
  }

  setServerUrl(input: string): string | null {
    const next = normalizeServerUrl(input)
    if (!next) return 'Use an http or https address without a username, password, query, or fragment.'
    if (next === this.library.serverUrl) return null
    let previous: URL
    let updated: URL
    try {
      previous = new URL(this.library.serverUrl)
      updated = new URL(next)
    } catch {
      return 'Use an http or https address without a username, password, query, or fragment.'
    }
    this.library.serverUrl = next
    if (previous.href !== updated.href) {
      this.library.session = null
      this.library.syncRevision = 0
      this.library.pendingScores = []
      this.library.scoreOwnerId = null
      this.healthToken += 1
      this.oidcToken += 1
      this.leaderboardToken += 1
      this.health = { loading: false, status: null, error: null }
      this.oidcEnabled = null
      this.leaderboard = { ...this.leaderboard, loading: false, error: null, data: null }
    }
    this.conflict = null
    this.syncError = null
    this.persist()
    return null
  }

  async checkHealth(): Promise<void> {
    const token = ++this.healthToken
    const base = this.library.serverUrl
    this.health = { loading: true, status: null, error: null }
    this.publish(false)
    try {
      const status = await this.api.health()
      if (token !== this.healthToken || base !== this.library.serverUrl) return
      this.health = { loading: false, status, error: null }
    } catch (error) {
      if (token !== this.healthToken || base !== this.library.serverUrl) return
      this.health = { loading: false, status: null, error: messageOf(error) }
    }
    this.publish(false)
  }

  async startOidc(): Promise<string | null> {
    const base = this.library.serverUrl
    const userId = this.library.session?.user.id ?? null
    try {
      const { verifier, challenge } = await createOidcProof()
      const authorizeUrl = await this.api.startOidc(challenge, window.location.origin, userId ? 'bind' : 'login')
      if (base !== this.library.serverUrl || userId !== (this.library.session?.user.id ?? null)) throw new Error('Account changed. Please try again.')
      savePendingOidc(window.sessionStorage, { verifier, state: new URL(authorizeUrl).searchParams.get('state')!, base, userId, createdAt: Date.now() })
      window.location.assign(authorizeUrl)
      return null
    } catch (error) { return messageOf(error) }
  }

  async completeOidc(): Promise<void> {
    try {
      const callback = consumeOidcCallback(window.sessionStorage, window.location, window.history, this.library.serverUrl, this.library.session?.user.id ?? null)
      if (!callback) return
      this.view = 'account'
      await this.api.exchangeOidc(callback.ticket, callback.verifier)
      await this.afterAuth()
    } catch (error) {
      this.view = 'account'
      this.notice = messageOf(error)
      this.publish(false)
    }
  }

  async oneTap(displayName?: string): Promise<string | null> {
    try {
      await this.api.oneTap(this.library.deviceKey, displayName)
      await this.afterAuth()
      return null
    } catch (error) {
      return messageOf(error)
    }
  }

  async register(username: string, password: string, displayName?: string): Promise<string | null> {
    try {
      await this.api.register(username, password, displayName)
      await this.afterAuth()
      return null
    } catch (error) {
      return messageOf(error)
    }
  }

  async login(username: string, password: string): Promise<string | null> {
    try {
      await this.api.login(username, password)
      await this.afterAuth()
      return null
    } catch (error) {
      return messageOf(error)
    }
  }

  async bind(username: string, password: string, displayName?: string): Promise<string | null> {
    try {
      await this.api.bind(username, password, displayName)
      this.notice = 'This guest is now a full account.'
      this.persist()
      return null
    } catch (error) {
      return messageOf(error)
    }
  }

  async updateProfile(patch: { displayName?: string; avatarSeed?: number }): Promise<string | null> {
    try {
      await this.api.updateProfile(patch)
      this.notice = 'Profile saved.'
      this.persist()
      return null
    } catch (error) {
      return messageOf(error)
    }
  }

  async logout(): Promise<void> {
    const message = await this.api.logout()
    if (this.library.session) return
    this.library.syncRevision = 0
    this.notice = message ?? 'Signed out.'
    this.conflict = null
    this.persist()
  }

  async syncNow(choice?: 'push' | 'pull'): Promise<void> {
    const context = this.accountContext()
    if (!context) {
      this.syncError = 'Sign in before syncing.'
      this.publish(false)
      return
    }
    const operation = this.syncQueue.then(() => this.performSync(context, choice))
    this.syncQueue = operation
    return operation
  }

  private async performSync(context: AccountContext, choice?: 'push' | 'pull'): Promise<void> {
    if (!this.sameAccount(context)) return
    const operationVersion = this.localVersion
    this.syncing = true
    this.syncError = null
    this.publish(false)
    try {
      const remote = await this.api.snapshot()
      this.assertAccount(context)
      const missing = !remote.exists || remote.revision === 0
      if (choice === 'pull') {
        if (missing) this.syncError = 'No cloud save exists for this account.'
        else await this.applySnapshot(remote, context)
      } else if (choice === 'push') {
        await this.pushSnapshot(missing ? 0 : remote.revision, true, context)
      } else if (missing) {
        await this.pushSnapshot(0, false, context)
      } else if (remote.schemaVersion !== 1) {
        this.syncError = 'This cloud save uses an unsupported schema version.'
      } else if (this.library.syncRevision === 0 && !this.hasLocalProgress() && operationVersion === this.localVersion) {
        await this.applySnapshot(remote, context)
      } else {
        const payload = this.currentPayload()
        const payloadVersion = this.localVersion
        const checksum = await payloadChecksum(payload)
        this.assertAccount(context)
        if (remote.checksum === checksum) {
          this.library.syncRevision = remote.revision
          if (payloadVersion === this.localVersion) this.library.dirty = false
          this.conflict = null
        } else if (this.library.syncRevision !== 0 && remote.revision === this.library.syncRevision) {
          await this.pushSnapshot(remote.revision, false, context)
        } else {
          this.conflict = remote
          this.syncError = 'This device and the cloud have different saves. Choose which copy to keep.'
        }
      }
      if (!this.conflict && !this.syncError) await this.flushPending()
    } catch (error) {
      if (!this.sameAccount(context)) return
      if (error instanceof ConflictError) {
        this.conflict = error.serverSnapshot
        this.syncError = error.message
      } else this.syncError = messageOf(error)
    } finally {
      this.syncing = false
      this.persist()
    }
  }

  async loadLeaderboard(patch?: Partial<AppSnapshot['leaderboard']>): Promise<void> {
    const token = ++this.leaderboardToken
    const request = { ...this.leaderboard, ...patch }
    this.leaderboard = { ...request, loading: true, error: null, data: null }
    this.publish(false)
    try {
      const data = await this.api.leaderboard(request.kind, {
        date: request.date,
        type: request.type,
        difficulty: request.difficulty,
        limit: 50,
      })
      if (token !== this.leaderboardToken) return
      this.leaderboard = { ...this.leaderboard, loading: false, data, error: null }
    } catch (error) {
      if (token !== this.leaderboardToken) return
      this.leaderboard = { ...this.leaderboard, loading: false, error: messageOf(error) }
    }
    this.publish(false)
  }

  private async loadOidc(): Promise<void> {
    const token = ++this.oidcToken
    const base = this.library.serverUrl
    const enabled = await this.api.oidcEnabled()
    if (token !== this.oidcToken || base !== this.library.serverUrl) return
    this.oidcEnabled = enabled
    this.publish(false)
  }

  private async afterAuth(): Promise<void> {
    const user = this.library.session?.user
    if (user) {
      if (this.library.scoreOwnerId !== user.id) this.library.syncRevision = 0
      this.library.scoreOwnerId = user.id
    }
    this.notice = user?.isGuest ? 'Playing with a guest cloud account.' : 'Signed in.'
    this.persist()
    await this.syncNow()
  }

  private async pushSnapshot(baseRevision: number, force: boolean, context: AccountContext): Promise<void> {
    const payloadVersion = this.localVersion
    const payload = this.currentPayload()
    const checksum = await payloadChecksum(payload)
    this.assertAccount(context)
    const saved = await this.api.putSnapshot({
      baseRevision,
      schemaVersion: 1,
      payload,
      checksum,
      deviceName: 'LibreSudoku Web',
      force,
    })
    this.assertAccount(context)
    if (!saved.exists || saved.revision <= 0) throw new ApiError('invalid_snapshot', 'The server did not acknowledge the cloud save.', 200)
    this.library.syncRevision = saved.revision
    this.library.dirty = payloadVersion !== this.localVersion
    this.conflict = null
    this.syncError = null
  }

  private async applySnapshot(remote: Snapshot, context: AccountContext): Promise<void> {
    this.assertAccount(context)
    if (!remote.exists || remote.revision <= 0 || remote.schemaVersion !== 1) {
      throw new ApiError('invalid_snapshot', 'This cloud save uses an unsupported schema version.', 200)
    }
    if (!remote.payload) throw new ApiError('invalid_snapshot', 'The cloud save has no payload.', 200)
    const checksum = await payloadChecksum(remote.payload)
    this.assertAccount(context)
    if (remote.checksum !== checksum) {
      throw new ApiError('checksum_mismatch', 'The cloud save checksum does not match its payload, so it was not applied.', 200)
    }
    const read = readCloudPayload(remote.payload)
    if ('error' in read) throw new ApiError('invalid_snapshot', read.error, 200)
    const submitted = new Set(this.library.submittedScoreIds)
    const games: PlayState[] = []
    const rawBoards: Library['rawBoards'] = {}
    const rawSaved: Library['rawSaved'] = {}
    for (const imported of read.games) {
      const id = crypto.randomUUID()
      const { rawBoard, rawSaved: savedRaw, ...fields } = imported
      games.push({
        ...fields,
        id,
        selected: null,
        notesMode: false,
        undo: [],
        redo: [],
        revealSolution: false,
        scoreSubmitted: submitted.has(fields.uid),
        dailyDate: read.dailyEntry?.boardUid === fields.uid ? read.dailyEntry.dateIso : undefined,
      })
      if (rawBoard) rawBoards[id] = rawBoard
      if (savedRaw) rawSaved[id] = savedRaw
    }
    this.library.games = games
    this.library.rawBoards = rawBoards
    this.library.rawSaved = rawSaved
    this.library.records = read.records
    this.library.preserved = read.preserved
    this.library.dailyCompleted = read.dailyCompleted
    this.library.dailyEntry = read.dailyEntry
    this.library.nextUid = Math.max(this.library.nextUid, games.reduce((highest, game) => Math.max(highest, game.uid + 1), 1))
    this.library.syncRevision = remote.revision
    this.library.dirty = false
    this.library.activeGameId = games[0]?.id ?? null
    this.localVersion += 1
    this.conflict = null
    this.syncError = null
    this.notice = 'Cloud save restored on this device.'
  }

  private currentPayload(): Record<string, unknown> {
    return buildCloudPayload({
      games: this.library.games.map((game) => gameFields(game, this.library.rawBoards[game.id] ?? null, this.library.rawSaved[game.id] ?? null)),
      records: this.library.records,
      preserved: this.library.preserved,
      dailyEntry: this.library.dailyEntry,
      dailyCompleted: this.library.dailyCompleted,
    })
  }

  private hasLocalProgress(): boolean {
    return this.library.games.length > 0 || this.library.records.length > 0 || this.library.dailyCompleted.length > 0
      || this.library.dailyEntry !== null
      || Object.values(this.library.preserved).some((items) => items.length > 0)
  }

  private accountContext(): AccountContext | null {
    const session = this.library.session
    if (!session || session.baseUrl !== this.library.serverUrl) return null
    return { baseUrl: session.baseUrl, userId: session.user.id }
  }

  private sameAccount(context: AccountContext): boolean {
    const current = this.accountContext()
    return current?.baseUrl === context.baseUrl && current.userId === context.userId
  }

  private assertAccount(context: AccountContext): void {
    if (!this.sameAccount(context)) throw new ReauthError()
  }

  private async queueWin(game: PlayState): Promise<void> {
    const session = this.library.session
    if (!session || session.baseUrl !== this.library.serverUrl) return
    const ownerId = session.user.id
    const raw = this.library.rawBoards[game.id]
    const difficulty = raw && typeof raw.difficulty === 'string' ? raw.difficulty : game.difficulty
    const boardHash = await sha256Hex(`${game.type}:${boardToString(game.givens)}`)
    if (this.library.session?.user.id !== ownerId || this.library.session.baseUrl !== this.library.serverUrl) return
    const next: PendingScore = {
      ownerId,
      boardHash,
      gameType: game.type,
      difficulty,
      durationMs: game.elapsedMs,
      mistakes: game.mistakes,
      hintsUsed: game.hintsUsed,
      isDaily: Boolean(game.dailyDate),
      dailyDate: game.dailyDate,
      statsSummary: this.stats(),
    }
    this.library.scoreOwnerId = ownerId
    this.library.pendingScores = mergePendingScore(this.library.pendingScores, next)
    this.persist()
    await this.flushPending()
  }

  private async flushPending(): Promise<void> {
    const context = this.accountContext()
    if (!context) return
    const key = `${context.baseUrl}\n${context.userId}`
    const existing = this.flushTasks.get(key)
    if (existing) return existing
    const task: Promise<void> = this.flushPendingFor(context).finally(() => {
      if (this.flushTasks.get(key) === task) this.flushTasks.delete(key)
    })
    this.flushTasks.set(key, task)
    return task
  }

  private async flushPendingFor(context: AccountContext): Promise<void> {
    while (this.sameAccount(context)) {
      const score = this.library.pendingScores.find((item) => item.ownerId === context.userId)
      if (!score) return
      try {
        await this.api.submitScore(score)
        // The server accepted this exact entry for its original account. A newer
        // replacement for the same board must remain queued and be sent next.
        this.library.pendingScores = this.library.pendingScores.filter((item) => item !== score)
        this.persist()
      } catch (error) {
        if (!this.sameAccount(context)) return
        if (error instanceof ReauthError) this.notice = error.message
        else this.notice = 'The win is saved on this device. The score stays queued for this account.'
        this.persist()
        return
      }
    }
  }

  private mutateActive(change: (game: PlayState) => PlayState): void {
    const game = this.activeGame()
    if (!game) return
    const next = change(game)
    if (next === game) return
    const becameWin = game.status !== 'won' && next.status === 'won'
    this.replaceGame(next)
    if (becameWin) {
      this.recordWin(next)
      this.persist()
      void this.queueWin(this.findGame(next.id) ?? next)
    }
  }

  private recordWin(game: PlayState): void {
    if (!this.library.records.some((record) => record.boardUid === game.uid)) {
      const record: LocalRecord = {
        boardUid: game.uid,
        type: game.type,
        difficulty: game.difficulty,
        completedAt: game.finishedAt ?? Date.now(),
        timeMs: game.elapsedMs,
        mistakes: game.mistakes,
        hintsUsed: game.hintsUsed,
        dailyDate: game.dailyDate,
      }
      this.library.records = [...this.library.records, record]
    }
    if (game.dailyDate && !this.library.dailyCompleted.includes(game.dailyDate)) {
      this.library.dailyCompleted = [...this.library.dailyCompleted, game.dailyDate].sort()
    }
    this.library.dirty = true
  }

  private addGame(game: PlayState): void {
    this.library.games = [...this.library.games, game]
    this.library.activeGameId = game.id
    if (game.dailyDate) this.library.dailyEntry = { dateIso: game.dailyDate, boardUid: game.uid }
    this.armedDigit = null
    this.eraseArmed = false
    this.library.dirty = true
    this.localVersion += 1
  }

  private deleteGame(gameId: string): void {
    const game = this.library.games.find((item) => item.id === gameId)
    this.library.games = this.library.games.filter((item) => item.id !== gameId)
    delete this.library.rawBoards[gameId]
    delete this.library.rawSaved[gameId]
    if (game && this.library.dailyEntry?.boardUid === game.uid) this.library.dailyEntry = null
    if (this.library.activeGameId === gameId) {
      this.library.activeGameId = null
      this.view = 'lobby'
    }
    this.library.dirty = true
    this.localVersion += 1
    this.dialog = null
    this.persist()
  }

  private replaceGame(game: PlayState, persist = true): void {
    this.library.games = this.library.games.map((item) => (item.id === game.id ? game : item))
    this.library.dirty = true
    this.localVersion += 1
    if (persist) this.persist()
    else this.publish(false)
  }

  private findGame(id: string): PlayState | undefined {
    return this.library.games.find((game) => game.id === id)
  }

  private takeUid(): number {
    const uid = this.library.nextUid
    this.library.nextUid += 1
    return uid
  }

  private persist(): void {
    this.saveWarning = saveLibrary(this.storage, this.library) ? null : 'This browser refused to store the game.'
    this.publish(false)
  }

  private publish(_unused: boolean): void {
    this.snapshot = this.render()
    for (const listener of this.listeners) listener()
  }

  private render(): AppSnapshot {
    return {
      ...this.library,
      preferences: this.library.preferences,
      games: this.library.games,
      view: this.view,
      dialog: this.dialog,
      generation: this.generation,
      syncing: this.syncing,
      syncError: this.syncError,
      conflict: this.conflict,
      notice: this.notice,
      saveWarning: this.saveWarning,
      leaderboard: this.leaderboard,
      health: this.health,
      oidcEnabled: this.oidcEnabled,
      armedDigit: this.armedDigit,
      eraseArmed: this.eraseArmed,
    }
  }
}

function selectedErasable(game: PlayState): boolean {
  const index = game.selected
  if (index === null || game.givens[index] !== 0) return false
  return (game.values[index] ?? 0) !== 0 || (game.notes[index] ?? 0) !== 0
}

function messageOf(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error) return error.message
  return 'Something went wrong.'
}

export function bestTimes(records: readonly LocalRecord[]): Array<{ type: GameType; difficulty: string; timeMs: number }> {
  const best = new Map<string, { type: GameType; difficulty: string; timeMs: number }>()
  for (const record of records) {
    const key = `${record.type}:${record.difficulty}`
    const current = best.get(key)
    if (!current || record.timeMs < current.timeMs) best.set(key, { type: record.type, difficulty: record.difficulty, timeMs: record.timeMs })
  }
  return [...best.values()]
}
