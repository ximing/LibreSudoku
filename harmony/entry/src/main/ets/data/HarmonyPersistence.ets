import { common, Want } from '@kit.AbilityKit'
import { preferences, relationalStore } from '@kit.ArkData'
import { fileIo as fs, picker } from '@kit.CoreFileKit'
import { audio } from '@kit.AudioKit'
import { media } from '@kit.MediaKit'
import { http } from '@kit.NetworkKit'
import { rcp } from '@kit.RemoteCommunicationKit'
import { pasteboard } from '@kit.BasicServicesKit'
import { vibrator } from '@kit.SensorServiceKit'
import { util } from '@kit.ArkTS'
import { cryptoFramework } from '@kit.CryptoArchitectureKit'
import { setRandomBytesImpl } from '../core/Sha256'
import { CloudApiClient, HttpTransport, HttpTransportRequest, HttpTransportResponse } from '../cloud/CloudClient'
import { CloudSyncService } from '../cloud/CloudSyncService'
import { CloudPersistedState } from '../core/CloudCodec'
import { GameEffectKind } from '../core/GameEngine'
import {
  AppSettings,
  Folder,
  GameDifficulty,
  GameType,
  RatingMetadata,
  RecordEntry,
  SavedGame,
  SudokuBoard
} from '../core/Types'
import { PersistenceDriver, SudokuRepository } from './Repository'

const DB_NAME = 'libresudoku.db'
const PREF_NAME = 'libresudoku_prefs'
const KEY_SETTINGS = 'app_settings_v1'
const KEY_CLOUD = 'cloud_state_v1'

export class ArkHttpTransport implements HttpTransport {
  async request(req: HttpTransportRequest): Promise<HttpTransportResponse> {
    if (req.method === 'PATCH') {
      const timeoutMs = req.timeoutMs > 0 ? req.timeoutMs : 15000
      const session = rcp.createSession({
        requestConfiguration: {
          transfer: {
            timeout: {
              connectMs: timeoutMs,
              transferMs: timeoutMs
            }
          }
        }
      })
      try {
        const hdrs: rcp.RequestHeaders = {}
        req.headers.forEach((v: string, k: string) => {
          hdrs[k] = v
        })
        const rcpReq = new rcp.Request(req.url, 'PATCH', hdrs, req.body ?? '')
        const res = await session.fetch(rcpReq)
        const bodyStr = res.toString() ?? ''
        return { status: res.statusCode, body: bodyStr }
      } finally {
        session.close()
      }
    }
    const client = http.createHttp()
    try {
      const headerObj: Record<string, string> = {}
      req.headers.forEach((v: string, k: string) => {
        headerObj[k] = v
      })
      let httpMethod: http.RequestMethod = http.RequestMethod.GET
      if (req.method === 'POST') httpMethod = http.RequestMethod.POST
      else if (req.method === 'PUT') httpMethod = http.RequestMethod.PUT

      const options: http.HttpRequestOptions = {
        method: httpMethod,
        header: headerObj,
        extraData: req.body,
        connectTimeout: req.timeoutMs,
        readTimeout: req.timeoutMs,
        expectDataType: http.HttpDataType.STRING
      }
      const res = await client.request(req.url, options)
      const bodyStr = typeof res.result === 'string' ? res.result : JSON.stringify(res.result ?? '')
      return { status: res.responseCode, body: bodyStr }
    } finally {
      client.destroy()
    }
  }
}

export class HarmonyPersistenceDriver implements PersistenceDriver {
  private ctx: common.UIAbilityContext
  private store: relationalStore.RdbStore | null = null
  private pref: preferences.Preferences | null = null
  private opening: Promise<relationalStore.RdbStore> | null = null
  private prefOpening: Promise<preferences.Preferences> | null = null
  private ioTail: Promise<void> = Promise.resolve()
  private inIo: boolean = false

  constructor(ctx: common.UIAbilityContext) {
    this.ctx = ctx
  }

  private enqueueIo<T>(job: () => Promise<T>): Promise<T> {
    if (this.inIo) return job()
    const run = this.ioTail.then(async (): Promise<T> => {
      this.inIo = true
      try {
        return await job()
      } finally {
        this.inIo = false
      }
    })
    this.ioTail = run.then((): void => {}, (): void => {})
    return run
  }

  private async db(): Promise<relationalStore.RdbStore> {
    if (this.store) return this.store
    if (!this.opening) this.opening = this.openStore()
    const opened = await this.opening
    this.store = opened
    return opened
  }

  private async openStore(): Promise<relationalStore.RdbStore> {
    const cfg: relationalStore.StoreConfig = {
      name: DB_NAME,
      securityLevel: relationalStore.SecurityLevel.S1
    }
    const rdb = await relationalStore.getRdbStore(this.ctx, cfg)
    await rdb.executeSql(
      'CREATE TABLE IF NOT EXISTS folder (uid INTEGER PRIMARY KEY, name TEXT NOT NULL, created_at INTEGER NOT NULL)'
    )
    await rdb.executeSql(
      'CREATE TABLE IF NOT EXISTS board (uid INTEGER PRIMARY KEY, initial_board TEXT NOT NULL, solved_board TEXT NOT NULL, difficulty TEXT NOT NULL, type TEXT NOT NULL, folder_id INTEGER, killer_cages TEXT, rating_metadata TEXT)'
    )
    await rdb.executeSql(
      'CREATE TABLE IF NOT EXISTS saved_game (board_uid INTEGER PRIMARY KEY, current_board TEXT NOT NULL, notes TEXT NOT NULL, timer INTEGER NOT NULL, completed INTEGER NOT NULL, give_up INTEGER NOT NULL, mistakes INTEGER NOT NULL, can_continue INTEGER NOT NULL, last_played INTEGER, started_at INTEGER, finished_at INTEGER)'
    )
    await rdb.executeSql(
      'CREATE TABLE IF NOT EXISTS record (board_uid INTEGER PRIMARY KEY, type TEXT NOT NULL, difficulty TEXT NOT NULL, date INTEGER NOT NULL, time INTEGER NOT NULL)'
    )
    this.store = rdb
    return rdb
  }

  private async prefs(): Promise<preferences.Preferences> {
    if (this.pref) return this.pref
    if (!this.prefOpening) {
      this.prefOpening = preferences.getPreferences(this.ctx, PREF_NAME)
    }
    this.pref = await this.prefOpening
    return this.pref
  }

  private async withTx(work: () => Promise<void>): Promise<void> {
    const rdb = await this.db()
    rdb.beginTransaction()
    try {
      await work()
      rdb.commit()
    } catch (err) {
      try {
        rdb.rollBack()
      } catch {
        // The original error is the one callers need.
      }
      if (err instanceof Error) {
        throw err
      }
      throw new Error('Database transaction failed')
    }
  }

  async loadFolders(): Promise<Folder[]> {
    if (!this.inIo) return this.enqueueIo(() => this.loadFolders())
    const rdb = await this.db()
    const rs = await rdb.querySql('SELECT uid, name, created_at FROM folder ORDER BY uid ASC')
    const out: Folder[] = []
    try {
      while (rs.goToNextRow()) {
        out.push({
          uid: rs.getLong(0),
          name: rs.getString(1),
          createdAt: rs.getLong(2)
        })
      }
    } finally {
      rs.close()
    }
    return out
  }

  async loadBoards(): Promise<SudokuBoard[]> {
    if (!this.inIo) return this.enqueueIo(() => this.loadBoards())
    const rdb = await this.db()
    const rs = await rdb.querySql(
      'SELECT uid, initial_board, solved_board, difficulty, type, folder_id, killer_cages, rating_metadata FROM board ORDER BY uid ASC'
    )
    const out: SudokuBoard[] = []
    try {
      while (rs.goToNextRow()) {
        const folderId = rs.isColumnNull(5) ? null : rs.getLong(5)
        const killerCages = rs.isColumnNull(6) ? null : rs.getString(6)
        const ratingStr = rs.isColumnNull(7) ? null : rs.getString(7)
        let ratingMeta: RatingMetadata | null = null
        if (ratingStr) {
          try {
            ratingMeta = JSON.parse(ratingStr) as RatingMetadata
          } catch {
            ratingMeta = null
          }
        }
        out.push({
          uid: rs.getLong(0),
          initialBoard: rs.getString(1),
          solvedBoard: rs.getString(2),
          difficulty: rs.getString(3) as GameDifficulty,
          type: rs.getString(4) as GameType,
          folderId,
          killerCages,
          ratingMetadata: ratingMeta
        })
      }
    } finally {
      rs.close()
    }
    return out
  }

  async loadSavedGames(): Promise<SavedGame[]> {
    if (!this.inIo) return this.enqueueIo(() => this.loadSavedGames())
    const rdb = await this.db()
    const rs = await rdb.querySql(
      'SELECT board_uid, current_board, notes, timer, completed, give_up, mistakes, can_continue, last_played, started_at, finished_at FROM saved_game ORDER BY board_uid ASC'
    )
    const out: SavedGame[] = []
    try {
      while (rs.goToNextRow()) {
        out.push({
          uid: rs.getLong(0),
          currentBoard: rs.getString(1),
          notes: rs.getString(2),
          timerSec: rs.getLong(3),
          completed: rs.getLong(4) !== 0,
          giveUp: rs.getLong(5) !== 0,
          mistakes: rs.getLong(6),
          canContinue: rs.getLong(7) !== 0,
          lastPlayed: rs.isColumnNull(8) ? null : rs.getLong(8),
          startedAt: rs.isColumnNull(9) ? null : rs.getLong(9),
          finishedAt: rs.isColumnNull(10) ? null : rs.getLong(10)
        })
      }
    } finally {
      rs.close()
    }
    return out
  }

  async loadRecords(): Promise<RecordEntry[]> {
    if (!this.inIo) return this.enqueueIo(() => this.loadRecords())
    const rdb = await this.db()
    const rs = await rdb.querySql(
      'SELECT board_uid, type, difficulty, date, time FROM record ORDER BY time ASC'
    )
    const out: RecordEntry[] = []
    try {
      while (rs.goToNextRow()) {
        out.push({
          boardUid: rs.getLong(0),
          type: rs.getString(1) as GameType,
          difficulty: rs.getString(2) as GameDifficulty,
          date: rs.getLong(3),
          timeSec: rs.getLong(4)
        })
      }
    } finally {
      rs.close()
    }
    return out
  }

  async saveBoard(board: SudokuBoard): Promise<void> {
    if (!this.inIo) return this.enqueueIo(() => this.saveBoard(board))
    const rdb = await this.db()
    const ratingStr = board.ratingMetadata ? JSON.stringify(board.ratingMetadata) : null
    await rdb.executeSql(
      'INSERT OR REPLACE INTO board (uid, initial_board, solved_board, difficulty, type, folder_id, killer_cages, rating_metadata) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [
        board.uid,
        board.initialBoard,
        board.solvedBoard,
        board.difficulty,
        board.type,
        board.folderId,
        board.killerCages,
        ratingStr
      ]
    )
  }

  async deleteBoard(uid: number): Promise<void> {
    if (!this.inIo) return this.enqueueIo(() => this.deleteBoard(uid))
    await this.withTx(async (): Promise<void> => {
      const rdb = await this.db()
      await rdb.executeSql('DELETE FROM record WHERE board_uid = ?', [uid])
      await rdb.executeSql('DELETE FROM saved_game WHERE board_uid = ?', [uid])
      await rdb.executeSql('DELETE FROM board WHERE uid = ?', [uid])
    })
  }

  async saveSavedGame(sg: SavedGame): Promise<void> {
    if (!this.inIo) return this.enqueueIo(() => this.saveSavedGame(sg))
    const rdb = await this.db()
    await rdb.executeSql(
      'INSERT OR REPLACE INTO saved_game (board_uid, current_board, notes, timer, completed, give_up, mistakes, can_continue, last_played, started_at, finished_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        sg.uid,
        sg.currentBoard,
        sg.notes,
        sg.timerSec,
        sg.completed ? 1 : 0,
        sg.giveUp ? 1 : 0,
        sg.mistakes,
        sg.canContinue ? 1 : 0,
        sg.lastPlayed,
        sg.startedAt,
        sg.finishedAt
      ]
    )
  }

  async deleteSavedGame(uid: number): Promise<void> {
    if (!this.inIo) return this.enqueueIo(() => this.deleteSavedGame(uid))
    const rdb = await this.db()
    await rdb.executeSql('DELETE FROM saved_game WHERE board_uid = ?', [uid])
  }

  async saveRecord(rec: RecordEntry): Promise<void> {
    if (!this.inIo) return this.enqueueIo(() => this.saveRecord(rec))
    const rdb = await this.db()
    await rdb.executeSql(
      'INSERT OR REPLACE INTO record (board_uid, type, difficulty, date, time) VALUES (?, ?, ?, ?, ?)',
      [rec.boardUid, rec.type, rec.difficulty, rec.date, rec.timeSec]
    )
  }

  async deleteRecord(boardUid: number): Promise<void> {
    if (!this.inIo) return this.enqueueIo(() => this.deleteRecord(boardUid))
    const rdb = await this.db()
    await rdb.executeSql('DELETE FROM record WHERE board_uid = ?', [boardUid])
  }

  async saveFolder(folder: Folder): Promise<void> {
    if (!this.inIo) return this.enqueueIo(() => this.saveFolder(folder))
    const rdb = await this.db()
    await rdb.executeSql(
      'INSERT OR REPLACE INTO folder (uid, name, created_at) VALUES (?, ?, ?)',
      [folder.uid, folder.name, folder.createdAt]
    )
  }

  async deleteFolder(uid: number): Promise<void> {
    if (!this.inIo) return this.enqueueIo(() => this.deleteFolder(uid))
    await this.withTx(async (): Promise<void> => {
      const rdb = await this.db()
      await rdb.executeSql('DELETE FROM record WHERE board_uid IN (SELECT uid FROM board WHERE folder_id = ?)', [uid])
      await rdb.executeSql('DELETE FROM saved_game WHERE board_uid IN (SELECT uid FROM board WHERE folder_id = ?)', [uid])
      await rdb.executeSql('DELETE FROM board WHERE folder_id = ?', [uid])
      await rdb.executeSql('DELETE FROM folder WHERE uid = ?', [uid])
    })
  }

  async replaceAllData(
    boards: SudokuBoard[],
    savedGames: SavedGame[],
    records: RecordEntry[],
    folders: Folder[]
  ): Promise<void> {
    if (!this.inIo) return this.enqueueIo(() => this.replaceAllData(boards, savedGames, records, folders))
    await this.withTx(async (): Promise<void> => {
      const rdb = await this.db()
      await rdb.executeSql('DELETE FROM record')
      await rdb.executeSql('DELETE FROM saved_game')
      await rdb.executeSql('DELETE FROM board')
      await rdb.executeSql('DELETE FROM folder')
      for (let i = 0; i < folders.length; i++) await this.saveFolder(folders[i])
      for (let i = 0; i < boards.length; i++) await this.saveBoard(boards[i])
      for (let i = 0; i < savedGames.length; i++) await this.saveSavedGame(savedGames[i])
      for (let i = 0; i < records.length; i++) await this.saveRecord(records[i])
    })
  }

  async loadSettings(): Promise<AppSettings | null> {
    if (!this.inIo) return this.enqueueIo(() => this.loadSettings())
    const p = await this.prefs()
    const raw = await p.get(KEY_SETTINGS, '')
    if (typeof raw !== 'string' || raw.length === 0) return null
    try {
      return JSON.parse(raw) as AppSettings
    } catch {
      return null
    }
  }

  async saveSettings(settings: AppSettings): Promise<void> {
    if (!this.inIo) return this.enqueueIo(() => this.saveSettings(settings))
    const p = await this.prefs()
    await p.put(KEY_SETTINGS, JSON.stringify(settings))
    await p.flush()
  }

  async loadCloudState(): Promise<CloudPersistedState | null> {
    if (!this.inIo) return this.enqueueIo(() => this.loadCloudState())
    const p = await this.prefs()
    const raw = await p.get(KEY_CLOUD, '')
    if (typeof raw !== 'string' || raw.length === 0) return null
    try {
      return JSON.parse(raw) as CloudPersistedState
    } catch {
      return null
    }
  }

  async saveCloudState(state: CloudPersistedState): Promise<void> {
    if (!this.inIo) return this.enqueueIo(() => this.saveCloudState(state))
    const p = await this.prefs()
    await p.put(KEY_CLOUD, JSON.stringify(state))
    await p.flush()
  }
}

/**
 * Tabletop sound engine playing the 6 raw WAV effects bundled in rawfile/.
 */
export class SoundManager {
  private ctx: common.UIAbilityContext
  private pool: media.SoundPool | null = null
  private soundIds: Map<GameEffectKind, number> = new Map()
  private readyIds: Set<number> = new Set()
  private pending: GameEffectKind[] = []
  private loading: boolean = false
  private released: boolean = false

  constructor(ctx: common.UIAbilityContext) {
    this.ctx = ctx
  }

  async init(): Promise<void> {
    if (this.pool || this.loading || this.released) return
    this.loading = true
    try {
      const info: audio.AudioRendererInfo = {
        usage: audio.StreamUsage.STREAM_USAGE_GAME,
        rendererFlags: 0
      }
      const pool = await media.createSoundPool(4, info)
      this.pool = pool
      pool.on('loadComplete', (soundId: number) => {
        this.readyIds.add(soundId)
        this.drain()
      })
      const files: Array<[GameEffectKind, string]> = [
        ['place', 'sfx_place.wav'],
        ['draft', 'sfx_draft.wav'],
        ['erase', 'sfx_erase.wav'],
        ['mistake', 'sfx_mistake.wav'],
        ['unit_complete', 'sfx_unit_complete.wav'],
        ['victory', 'sfx_victory.wav']
      ]
      for (let i = 0; i < files.length; i++) {
        const entry = files[i]
        try {
          const fd = await this.ctx.resourceManager.getRawFd(entry[1])
          const id = await pool.load(fd.fd, fd.offset, fd.length)
          this.soundIds.set(entry[0], id)
        } catch {
          // Ignore individual asset failure
        } finally {
          try {
            this.ctx.resourceManager.closeRawFd(entry[1])
          } catch {
            // closeRawFd is safe to retry after a failed open
          }
        }
      }
      this.drain()
    } catch {
      this.pool = null
    } finally {
      this.loading = false
    }
  }

  async release(): Promise<void> {
    this.released = true
    this.pending = []
    const pool = this.pool
    this.pool = null
    this.readyIds.clear()
    this.soundIds.clear()
    if (pool) {
      try {
        await pool.release()
      } catch {
        // Already torn down
      }
    }
  }

  play(kind: GameEffectKind, enabled: boolean): void {
    if (!enabled || kind === 'none' || this.released) return
    if (!this.pool) {
      this.pending.push(kind)
      this.init().catch(() => {})
      return
    }
    const id = this.soundIds.get(kind)
    if (id === undefined || !this.readyIds.has(id)) {
      this.pending.push(kind)
      return
    }
    this.playNow(kind, id)
  }

  private drain(): void {
    if (!this.pool || this.pending.length === 0) return
    const queued = this.pending.slice()
    this.pending = []
    for (let i = 0; i < queued.length; i++) {
      const kind = queued[i]
      const id = this.soundIds.get(kind)
      if (id === undefined || !this.readyIds.has(id)) {
        this.pending.push(kind)
        continue
      }
      this.playNow(kind, id)
    }
  }

  private playNow(kind: GameEffectKind, id: number): void {
    if (!this.pool) return
    let vol = 0.62
    if (kind === 'draft') vol = 0.55
    else if (kind === 'erase') vol = 0.56
    else if (kind === 'mistake') vol = 0.58
    else if (kind === 'unit_complete') vol = 0.68
    else if (kind === 'victory') vol = 0.76
    const params: media.PlayParameters = {
      loop: 0,
      rate: audio.AudioRendererRate.RENDER_RATE_NORMAL,
      leftVolume: vol,
      rightVolume: vol,
      priority: kind === 'victory' || kind === 'unit_complete' ? 2 : 1
    }
    this.pool.play(id, params).catch(() => {})
  }
}

/**
 * Platform utilities: clipboard, system browser OIDC launch, file picker import/export.
 */
export function triggerHaptic(kind: 'tap' | 'error' | 'celebrate'): void {
  try {
    const duration = kind === 'error' ? 45 : (kind === 'celebrate' ? 30 : 12)
    vibrator.startVibration(
      { type: 'time', duration },
      { id: 0, usage: 'touch' }
    ).catch(() => {})
  } catch {
    // Gracefully degrade on devices without vibrator hardware
  }
}

export async function copyToClipboard(text: string): Promise<void> {
  try {
    const data = pasteboard.createData(pasteboard.MIMETYPE_TEXT_PLAIN, text)
    await pasteboard.getSystemPasteboard().setData(data)
  } catch {
    // Ignore
  }
}

export async function openExternalUrl(ctx: common.UIAbilityContext, url: string): Promise<void> {
  const want: Want = {
    action: 'ohos.want.action.viewData',
    entities: ['entity.system.browsable'],
    uri: url
  }
  await ctx.startAbility(want)
}

export async function pickTextFile(ctx: common.UIAbilityContext): Promise<string | null> {
  const docPicker = new picker.DocumentViewPicker(ctx)
  const opts = new picker.DocumentSelectOptions()
  opts.maxSelectNumber = 1
  const uris = await docPicker.select(opts)
  if (!uris || uris.length === 0) return null
  return await readTextFromUri(uris[0])
}

export async function readTextFromUri(uri: string): Promise<string | null> {
  let file: fs.File | null = null
  try {
    file = fs.openSync(uri, fs.OpenMode.READ_ONLY)
    const stat = fs.statSync(file.fd)
    const buf = new ArrayBuffer(Math.min(stat.size, 8 * 1024 * 1024))
    const readLen = fs.readSync(file.fd, buf)
    const decoder = util.TextDecoder.create('utf-8')
    return decoder.decodeToString(new Uint8Array(buf, 0, readLen))
  } catch {
    return null
  } finally {
    if (file) {
      try {
        fs.closeSync(file.fd)
      } catch {
        // ignore
      }
    }
  }
}

export async function saveTextFile(
  ctx: common.UIAbilityContext,
  suggestedName: string,
  content: string
): Promise<boolean> {
  const docPicker = new picker.DocumentViewPicker(ctx)
  const opts = new picker.DocumentSaveOptions()
  opts.newFileNames = [suggestedName]
  const uris = await docPicker.save(opts)
  if (!uris || uris.length === 0) return false
  let file: fs.File | null = null
  try {
    file = fs.openSync(uris[0], fs.OpenMode.WRITE_ONLY | fs.OpenMode.TRUNC)
    fs.writeSync(file.fd, content)
    return true
  } catch {
    return false
  } finally {
    if (file) {
      try {
        fs.closeSync(file.fd)
      } catch {
        // ignore
      }
    }
  }
}

export class AppServices {
  readonly ctx: common.UIAbilityContext
  readonly repo: SudokuRepository
  readonly cloud: CloudSyncService
  readonly sound: SoundManager

  constructor(ctx: common.UIAbilityContext) {
    this.ctx = ctx
    const driver = new HarmonyPersistenceDriver(ctx)
    this.repo = new SudokuRepository(driver)
    const api = new CloudApiClient(new ArkHttpTransport())
    this.cloud = new CloudSyncService(this.repo, api, 'HarmonyOS')
    this.sound = new SoundManager(ctx)
  }
}

let globalServices: AppServices | null = null
let randomInstalled: boolean = false

function installPlatformRandom(): void {
  if (randomInstalled) return
  randomInstalled = true
  setRandomBytesImpl((length: number): Uint8Array => {
    const random = cryptoFramework.createRandom()
    const blob = random.generateRandomSync(length)
    return new Uint8Array(blob.data)
  })
}

export function getAppServices(ctx: common.UIAbilityContext): AppServices {
  installPlatformRandom()
  if (!globalServices) {
    globalServices = new AppServices(ctx)
  }
  return globalServices
}

export function releaseAppSounds(): void {
  if (!globalServices) return
  globalServices.sound.release().catch(() => {})
}
