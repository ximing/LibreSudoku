import {
  AuthResponse,
  CloudSnapshot,
  CloudUser,
  LeaderboardEntry,
  LeaderboardResponse,
  PendingScore
} from '../core/CloudCodec'
import { GameDifficulty, GameType } from '../core/Types'

export interface HttpTransportRequest {
  url: string
  method: 'GET' | 'POST' | 'PUT' | 'PATCH'
  headers: Map<string, string>
  body?: string
  timeoutMs: number
}

export interface HttpTransportResponse {
  status: number
  body: string
}

export interface HttpTransport {
  request(req: HttpTransportRequest): Promise<HttpTransportResponse>
}

export class CloudApiError extends Error {
  readonly status: number
  readonly code: string
  readonly serverSnapshot: CloudSnapshot | null

  constructor(status: number, code: string, message: string, serverSnapshot: CloudSnapshot | null = null) {
    super(message)
    this.status = status
    this.code = code
    this.serverSnapshot = serverSnapshot
  }
}

export interface OidcStatusResponse {
  enabled: boolean
  webEnabled: boolean
}

export interface ScoreSubmitResponse {
  scoreId: string
  improved: boolean
}

interface RawErrorBody {
  error?: string
  message?: string
  serverSnapshot?: RawSnapshotBody
}

interface RawSnapshotBody {
  exists?: boolean
  revision?: number
  schemaVersion?: number
  payload?: Object | null
  checksum?: string
  deviceName?: string
  updatedAt?: string | null
}

interface RawUserBody {
  id?: string
  username?: string | null
  displayName?: string
  avatarSeed?: number
  isGuest?: boolean
  createdAt?: string
  oidcLinked?: boolean
  hasPassword?: boolean
}

interface RawAuthBody {
  accessToken?: string
  refreshToken?: string
  expiresInSec?: number
  user?: RawUserBody
}

interface RawMeBody {
  user?: RawUserBody
}

interface RawOidcStatus {
  enabled?: boolean
  webEnabled?: boolean
}

interface RawOidcStart {
  authorizeUrl?: string
}

interface RawScoreBody {
  scoreId?: string
  improved?: boolean
}

interface RawLeaderboardEntry {
  rank?: number
  userId?: string
  displayName?: string
  avatarSeed?: number
  durationMs?: number
  mistakes?: number
  hintsUsed?: number
  gamesCompleted?: number
  currentStreak?: number
  bestStreak?: number
  dailyStreak?: number
  completedAt?: string
  isMe?: boolean
}

interface RawLeaderboardBody {
  board?: string
  date?: string | null
  type?: string | null
  difficulty?: string | null
  entries?: RawLeaderboardEntry[]
  myEntry?: RawLeaderboardEntry | null
  totalPlayers?: number
}

function parseUser(raw: RawUserBody | undefined): CloudUser {
  return {
    id: raw?.id ?? '',
    username: raw?.username ?? null,
    displayName: raw?.displayName ?? 'Player',
    avatarSeed: typeof raw?.avatarSeed === 'number' ? raw.avatarSeed : 0,
    isGuest: Boolean(raw?.isGuest),
    createdAt: raw?.createdAt ?? '',
    oidcLinked: Boolean(raw?.oidcLinked),
    hasPassword: Boolean(raw?.hasPassword)
  }
}

function parseAuth(raw: RawAuthBody): AuthResponse {
  return {
    accessToken: raw.accessToken ?? '',
    refreshToken: raw.refreshToken ?? '',
    expiresInSec: typeof raw.expiresInSec === 'number' ? raw.expiresInSec : 900,
    user: parseUser(raw.user)
  }
}

function parseSnapshot(raw: RawSnapshotBody): CloudSnapshot {
  return {
    exists: Boolean(raw.exists),
    revision: typeof raw.revision === 'number' ? raw.revision : 0,
    schemaVersion: typeof raw.schemaVersion === 'number' ? raw.schemaVersion : 1,
    payloadJson: raw.payload !== undefined && raw.payload !== null ? JSON.stringify(raw.payload) : null,
    checksum: raw.checksum ?? '',
    deviceName: raw.deviceName ?? '',
    updatedAt: raw.updatedAt ?? null
  }
}

function parseLeaderboardEntry(raw: RawLeaderboardEntry): LeaderboardEntry {
  return {
    rank: typeof raw.rank === 'number' ? raw.rank : 0,
    userId: raw.userId ?? '',
    displayName: raw.displayName ?? 'Player',
    avatarSeed: typeof raw.avatarSeed === 'number' ? raw.avatarSeed : 0,
    durationMs: typeof raw.durationMs === 'number' ? raw.durationMs : 0,
    mistakes: typeof raw.mistakes === 'number' ? raw.mistakes : 0,
    hintsUsed: typeof raw.hintsUsed === 'number' ? raw.hintsUsed : 0,
    gamesCompleted: typeof raw.gamesCompleted === 'number' ? raw.gamesCompleted : 0,
    currentStreak: typeof raw.currentStreak === 'number' ? raw.currentStreak : 0,
    bestStreak: typeof raw.bestStreak === 'number' ? raw.bestStreak : 0,
    dailyStreak: typeof raw.dailyStreak === 'number' ? raw.dailyStreak : 0,
    completedAt: raw.completedAt ?? '',
    isMe: Boolean(raw.isMe)
  }
}

export function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '')
}

export class CloudApiClient {
  private transport: HttpTransport

  constructor(transport: HttpTransport) {
    this.transport = transport
  }

  private async send(
    baseUrl: string,
    path: string,
    method: 'GET' | 'POST' | 'PUT' | 'PATCH',
    bodyJson?: string,
    bearerToken?: string | null,
    timeoutMs: number = 15000
  ): Promise<string> {
    const headers = new Map<string, string>()
    headers.set('Accept', 'application/json')
    if (bodyJson !== undefined) {
      headers.set('Content-Type', 'application/json')
    }
    if (bearerToken) {
      headers.set('Authorization', `Bearer ${bearerToken}`)
    }
    const res = await this.transport.request({
      url: `${normalizeBaseUrl(baseUrl)}${path}`,
      method,
      headers,
      body: bodyJson,
      timeoutMs
    })
    if (res.status >= 200 && res.status < 300) {
      return res.body
    }
    let code = `http_${res.status}`
    let msg = `HTTP ${res.status}`
    let conflictSnap: CloudSnapshot | null = null
    try {
      const errObj = JSON.parse(res.body) as RawErrorBody
      if (errObj.error) code = errObj.error
      if (errObj.message) msg = errObj.message
      if (errObj.serverSnapshot) {
        conflictSnap = parseSnapshot(errObj.serverSnapshot)
      }
    } catch {
      if (res.body.length > 0 && res.body.length < 200) msg = res.body
    }
    throw new CloudApiError(res.status, code, msg, conflictSnap)
  }

  private readJson<T>(body: string): T {
    try {
      return JSON.parse(body) as T
    } catch {
      throw new CloudApiError(200, 'bad_json', 'Server returned a non-JSON response')
    }
  }

  async checkHealth(baseUrl: string): Promise<boolean> {
    const body = await this.send(baseUrl, '/health', 'GET', undefined, null, 8000)
    return body.includes('"ok"')
  }

  async getOidcStatus(baseUrl: string): Promise<OidcStatusResponse> {
    const body = await this.send(baseUrl, '/api/auth/oidc/status', 'GET', undefined, null, 8000)
    const parsed = this.readJson<Object>(body) as RawOidcStatus
    return {
      enabled: Boolean(parsed.enabled),
      webEnabled: Boolean(parsed.webEnabled)
    }
  }

  async startMobileOidc(
    baseUrl: string,
    mode: 'login' | 'bind',
    appChallenge: string,
    deviceName: string,
    bearerToken: string | null
  ): Promise<string> {
    const payload = JSON.stringify({ mode, appChallenge, deviceName })
    const body = await this.send(baseUrl, '/api/auth/oidc/mobile/start', 'POST', payload, bearerToken)
    const parsed = this.readJson<Object>(body) as RawOidcStart
    return parsed.authorizeUrl ?? ''
  }

  async exchangeMobileOidc(
    baseUrl: string,
    ticket: string,
    appVerifier: string,
    deviceName: string
  ): Promise<AuthResponse> {
    const payload = JSON.stringify({ ticket, appVerifier, deviceName })
    const body = await this.send(baseUrl, '/api/auth/oidc/mobile/exchange', 'POST', payload)
    return parseAuth(this.readJson<Object>(body) as RawAuthBody)
  }

  async oneTapGuest(
    baseUrl: string,
    deviceKey: string,
    deviceName: string,
    displayName?: string
  ): Promise<AuthResponse> {
    const parts: string[] = [
      `"deviceKey":${JSON.stringify(deviceKey)}`,
      `"deviceName":${JSON.stringify(deviceName)}`
    ]
    if (displayName && displayName.trim().length > 0) {
      parts.push(`"displayName":${JSON.stringify(displayName.trim())}`)
    }
    const body = await this.send(baseUrl, '/api/v1/auth/one-tap', 'POST', '{' + parts.join(',') + '}')
    return parseAuth(this.readJson<Object>(body) as RawAuthBody)
  }

  async register(
    baseUrl: string,
    username: string,
    password: string,
    displayName: string,
    email: string,
    deviceName: string
  ): Promise<AuthResponse> {
    const parts: string[] = [
      `"username":${JSON.stringify(username.trim())}`,
      `"password":${JSON.stringify(password)}`,
      `"deviceName":${JSON.stringify(deviceName)}`
    ]
    if (displayName.trim().length > 0) parts.push(`"displayName":${JSON.stringify(displayName.trim())}`)
    if (email.trim().length > 0) parts.push(`"email":${JSON.stringify(email.trim())}`)
    const body = await this.send(baseUrl, '/api/v1/auth/register', 'POST', '{' + parts.join(',') + '}')
    return parseAuth(this.readJson<Object>(body) as RawAuthBody)
  }

  async login(
    baseUrl: string,
    username: string,
    password: string,
    deviceName: string
  ): Promise<AuthResponse> {
    const payload = JSON.stringify({
      username: username.trim(),
      password,
      deviceName
    })
    const body = await this.send(baseUrl, '/api/v1/auth/login', 'POST', payload)
    return parseAuth(this.readJson<Object>(body) as RawAuthBody)
  }

  async bindCredentials(
    baseUrl: string,
    bearerToken: string,
    username: string,
    password: string,
    displayName: string,
    email: string
  ): Promise<CloudUser> {
    const parts: string[] = [
      `"username":${JSON.stringify(username.trim())}`,
      `"password":${JSON.stringify(password)}`
    ]
    if (displayName.trim().length > 0) parts.push(`"displayName":${JSON.stringify(displayName.trim())}`)
    if (email.trim().length > 0) parts.push(`"email":${JSON.stringify(email.trim())}`)
    const body = await this.send(baseUrl, '/api/v1/auth/bind', 'POST', '{' + parts.join(',') + '}', bearerToken)
    return parseUser((this.readJson<Object>(body) as RawMeBody).user)
  }

  async refresh(baseUrl: string, refreshToken: string): Promise<AuthResponse> {
    const payload = JSON.stringify({ refreshToken })
    const body = await this.send(baseUrl, '/api/v1/auth/refresh', 'POST', payload)
    return parseAuth(this.readJson<Object>(body) as RawAuthBody)
  }

  async logout(baseUrl: string, refreshToken: string): Promise<void> {
    const payload = JSON.stringify({ refreshToken })
    await this.send(baseUrl, '/api/v1/auth/logout', 'POST', payload)
  }

  async getMe(baseUrl: string, bearerToken: string): Promise<CloudUser> {
    const body = await this.send(baseUrl, '/api/v1/me', 'GET', undefined, bearerToken)
    return parseUser((this.readJson<Object>(body) as RawMeBody).user)
  }

  async updateProfile(
    baseUrl: string,
    bearerToken: string,
    displayName: string,
    avatarSeed: number
  ): Promise<CloudUser> {
    const payload = JSON.stringify({ displayName: displayName.trim(), avatarSeed })
    const body = await this.send(baseUrl, '/api/v1/me', 'PATCH', payload, bearerToken)
    return parseUser((this.readJson<Object>(body) as RawMeBody).user)
  }

  async getSnapshot(baseUrl: string, bearerToken: string): Promise<CloudSnapshot> {
    const body = await this.send(baseUrl, '/api/v1/sync/snapshot', 'GET', undefined, bearerToken, 30000)
    return parseSnapshot(this.readJson<Object>(body) as RawSnapshotBody)
  }

  async putSnapshot(
    baseUrl: string,
    bearerToken: string,
    baseRevision: number,
    canonicalPayloadJson: string,
    checksum: string,
    deviceName: string,
    force: boolean
  ): Promise<CloudSnapshot> {
    const bodyStr =
      `{"baseRevision":${baseRevision},"schemaVersion":1,"payload":${canonicalPayloadJson},"checksum":${JSON.stringify(checksum)},"deviceName":${JSON.stringify(deviceName)},"force":${force ? 'true' : 'false'}}`
    const body = await this.send(baseUrl, '/api/v1/sync/snapshot', 'PUT', bodyStr, bearerToken, 30000)
    return parseSnapshot(this.readJson<Object>(body) as RawSnapshotBody)
  }

  async submitScore(baseUrl: string, bearerToken: string, score: PendingScore): Promise<ScoreSubmitResponse> {
    const parts: string[] = [
      `"boardHash":${JSON.stringify(score.boardHash)}`,
      `"gameType":${JSON.stringify(score.gameType)}`,
      `"difficulty":${JSON.stringify(score.difficulty)}`,
      `"durationMs":${score.durationMs}`,
      `"mistakes":${score.mistakes}`,
      `"hintsUsed":${score.hintsUsed}`,
      `"isDaily":${score.isDaily ? 'true' : 'false'}`
    ]
    if (score.isDaily && score.dailyDate) {
      parts.push(`"dailyDate":${JSON.stringify(score.dailyDate)}`)
    }
    parts.push(`"statsSummary":${JSON.stringify(score.statsSummary)}`)
    const body = await this.send(baseUrl, '/api/v1/scores', 'POST', '{' + parts.join(',') + '}', bearerToken)
    const parsed = this.readJson<Object>(body) as RawScoreBody
    return {
      scoreId: parsed.scoreId ?? '',
      improved: Boolean(parsed.improved)
    }
  }

  async getDailyLeaderboard(
    baseUrl: string,
    dateIso: string,
    bearerToken: string | null,
    limit: number = 50
  ): Promise<LeaderboardResponse> {
    const body = await this.send(
      baseUrl,
      `/api/v1/leaderboards/daily?date=${encodeURIComponent(dateIso)}&limit=${limit}`,
      'GET',
      undefined,
      bearerToken
    )
    return this.parseLeaderboard(this.readJson<Object>(body) as RawLeaderboardBody)
  }

  async getClassicLeaderboard(
    baseUrl: string,
    type: GameType,
    difficulty: GameDifficulty,
    bearerToken: string | null,
    limit: number = 50
  ): Promise<LeaderboardResponse> {
    const body = await this.send(
      baseUrl,
      `/api/v1/leaderboards/classic?type=${encodeURIComponent(type)}&difficulty=${encodeURIComponent(difficulty)}&limit=${limit}`,
      'GET',
      undefined,
      bearerToken
    )
    return this.parseLeaderboard(this.readJson<Object>(body) as RawLeaderboardBody)
  }

  async getStreakLeaderboard(
    baseUrl: string,
    bearerToken: string | null,
    limit: number = 50
  ): Promise<LeaderboardResponse> {
    const body = await this.send(
      baseUrl,
      `/api/v1/leaderboards/streak?limit=${limit}`,
      'GET',
      undefined,
      bearerToken
    )
    return this.parseLeaderboard(this.readJson<Object>(body) as RawLeaderboardBody)
  }

  private parseLeaderboard(raw: RawLeaderboardBody): LeaderboardResponse {
    const entries: LeaderboardEntry[] = []
    if (Array.isArray(raw.entries)) {
      for (let i = 0; i < raw.entries.length; i++) {
        entries.push(parseLeaderboardEntry(raw.entries[i]))
      }
    }
    return {
      board: raw.board ?? '',
      date: raw.date ?? null,
      type: raw.type ?? null,
      difficulty: raw.difficulty ?? null,
      entries,
      myEntry: raw.myEntry ? parseLeaderboardEntry(raw.myEntry) : null,
      totalPlayers: typeof raw.totalPlayers === 'number' ? raw.totalPlayers : entries.length
    }
  }
}
