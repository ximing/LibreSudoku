import { normalizeServerUrl } from './codec.ts'
import { scoreBody, type AuthResponse, type Leaderboard, type ScoreInput, type Session, type Snapshot, type User } from './types.ts'

export class ApiError extends Error {
  readonly code: string
  readonly status: number

  constructor(code: string, message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
  }
}

export class ConflictError extends ApiError {
  readonly serverSnapshot: Snapshot

  constructor(message: string, serverSnapshot: Snapshot) {
    super('revision_conflict', message, 409)
    this.name = 'ConflictError'
    this.serverSnapshot = serverSnapshot
  }
}

export class ReauthError extends ApiError {
  constructor() {
    super('reauth', 'Sign in again to continue.', 401)
    this.name = 'ReauthError'
  }
}

export interface ApiPorts {
  getBase: () => string
  getSession: () => Session | null
  setSession: (session: Session | null) => void
}

const DEVICE_NAME = 'LibreSudoku Web'

export function createApi(ports: ApiPorts) {
  let refreshTask: { base: string; token: string; promise: Promise<void> } | null = null
  let authRequest = 0

  async function refresh(base: string): Promise<void> {
    const existing = ports.getSession()
    if (!existing || existing.baseUrl !== base || ports.getBase() !== base) throw new ReauthError()
    if (refreshTask?.base === base && refreshTask.token === existing.refreshToken) return refreshTask.promise
    const task: Promise<void> = refreshOnce(base, existing).finally(() => {
      if (refreshTask?.promise === task) refreshTask = null
    })
    refreshTask = { base, token: existing.refreshToken, promise: task }
    return task
  }

  async function refreshOnce(base: string, existing: Session): Promise<void> {
    const response = await fetchJson(base, '/api/v1/auth/refresh', {
      method: 'POST',
      body: { refreshToken: existing.refreshToken },
    })
    if (ports.getBase() !== base) throw new ApiError('stale_origin', 'Server address changed before refresh finished.', 0)
    if (response.status === 401) {
      clearIfUnchanged(existing)
      throw new ReauthError()
    }
    if (!response.ok) throw response.error ?? new ApiError('refresh_failed', 'Could not refresh the session.', response.status)
    const next = parseSession(response.body, base)
    if (ports.getBase() !== base) throw new ApiError('stale_origin', 'Server address changed before refresh finished.', 0)
    const current = ports.getSession()
    if (!current || current.baseUrl !== existing.baseUrl || current.refreshToken !== existing.refreshToken) throw new ReauthError()
    ports.setSession(next)
  }

  function clearIfUnchanged(previous: Session) {
    const current = ports.getSession()
    if (current && current.accessToken === previous.accessToken && current.refreshToken === previous.refreshToken
      && current.user.id === previous.user.id && current.baseUrl === previous.baseUrl) ports.setSession(null)
  }

  async function ensureFresh(base: string, expected: Session): Promise<void> {
    const session = ports.getSession()
    if (!session || session.baseUrl !== base || session.user.id !== expected.user.id) throw new ReauthError()
    if (session.expiresAt - Date.now() > 30_000) return
    try {
      await refresh(base)
      const current = ports.getSession()
      if (!current || current.baseUrl !== base || current.user.id !== expected.user.id) throw new ReauthError()
    } catch (error) {
      if (error instanceof ReauthError) throw error
    }
  }

  async function send(path: string, init: { method?: string; body?: unknown; auth?: boolean; retry?: boolean } = {}): Promise<unknown> {
    const base = ports.getBase()
    const requested = init.auth ? ports.getSession() : null
    let authorized: Session | null = null
    if (init.auth) {
      if (!requested || requested.baseUrl !== base) throw new ReauthError()
      await ensureFresh(base, requested)
      authorized = ports.getSession()
      if (!authorized || authorized.baseUrl !== base || authorized.user.id !== requested.user.id || ports.getBase() !== base) throw new ReauthError()
    }
    const headers = new Headers({ accept: 'application/json' })
    if (init.body !== undefined) headers.set('content-type', 'application/json')
    if (init.auth) {
      if (!authorized) throw new ReauthError()
      headers.set('authorization', `Bearer ${authorized.accessToken}`)
    }
    const response = await fetchJson(base, path, { method: init.method ?? 'GET', body: init.body, headers })
    if (init.auth && response.status === 401 && !init.retry) {
      const current = ports.getSession()
      if (!authorized || !current || current.baseUrl !== authorized.baseUrl || current.refreshToken !== authorized.refreshToken) throw new ReauthError()
      await refresh(base)
      return send(path, { ...init, retry: true })
    }
    if (init.auth && response.status === 401) {
      if (authorized) clearIfUnchanged(authorized)
      throw new ReauthError()
    }
    if (response.status === 409 && response.error?.code === 'revision_conflict' && response.snapshot) {
      throw new ConflictError(response.error.message, response.snapshot)
    }
    if (!response.ok) throw response.error ?? new ApiError('request_failed', 'The request failed.', response.status)
    return response.body
  }

  return {
    async health(): Promise<string> {
      const body = await send('/health')
      if (!isRecord(body) || typeof body.status !== 'string') throw new ApiError('invalid_response', 'Health check was unreadable.', 200)
      return body.status
    },
    async oidcEnabled(): Promise<boolean> {
      try {
        const body = await send('/api/auth/oidc/status')
        return isRecord(body) && body.webEnabled === true
      } catch {
        return false
      }
    },
    async startOidc(appChallenge: string, origin: string, mode: 'login' | 'bind'): Promise<string> {
      const body = await send('/api/auth/oidc/web/start', { method: 'POST', auth: mode === 'bind', body: { appChallenge, origin, mode, deviceName: DEVICE_NAME } })
      if (!isRecord(body) || typeof body.authorizeUrl !== 'string') throw new ApiError('invalid_response', 'Sign-in response was unreadable.', 200)
      const url = new URL(body.authorizeUrl)
      if (url.protocol !== 'https:' || url.username || url.password || !/^[\w-]{43}$/.test(url.searchParams.get('state') ?? '')) throw new ApiError('invalid_response', 'Sign-in response was unreadable.', 200)
      return url.href
    },
    async exchangeOidc(ticket: string, appVerifier: string): Promise<Session> {
      return saveAuth('/api/auth/oidc/web/exchange', { ticket, appVerifier, deviceName: DEVICE_NAME })
    },
    async oneTap(deviceKey: string, displayName?: string): Promise<Session> {
      return saveAuth('/api/v1/auth/one-tap', compact({ deviceKey, deviceName: DEVICE_NAME, displayName }))
    },
    async register(username: string, password: string, displayName?: string): Promise<Session> {
      return saveAuth('/api/v1/auth/register', compact({ username, password, deviceName: DEVICE_NAME, displayName }))
    },
    async login(username: string, password: string): Promise<Session> {
      return saveAuth('/api/v1/auth/login', compact({ username, password, deviceName: DEVICE_NAME }))
    },
    async bind(username: string, password: string, displayName?: string): Promise<User> {
      const base = ports.getBase()
      const body = await send('/api/v1/auth/bind', { method: 'POST', auth: true, body: compact({ username, password, displayName }) })
      if (!isRecord(body)) throw new ApiError('invalid_response', 'Account binding was unreadable.', 200)
      const user = parseUser(body.user)
      updateCachedUser(user, base)
      return user
    },
    async logout(): Promise<string | null> {
      authRequest += 1
      const session = ports.getSession()
      const base = ports.getBase()
      let message: string | null = null
      try {
        if (session && session.baseUrl === base) {
          const response = await fetchJson(base, '/api/v1/auth/logout', { method: 'POST', body: { refreshToken: session.refreshToken } })
          if (!response.ok) message = 'Signed out on this device. The server could not confirm logout.'
        }
      } catch {
        message = 'Signed out on this device. The network logout did not finish.'
      } finally {
        if (session) clearIfUnchanged(session)
        else ports.setSession(null)
      }
      return message
    },
    async profile(): Promise<User> {
      const base = ports.getBase()
      const body = await send('/api/v1/me', { auth: true })
      if (!isRecord(body)) throw new ApiError('invalid_response', 'Profile was unreadable.', 200)
      const user = parseUser(body.user)
      updateCachedUser(user, base)
      return user
    },
    async updateProfile(patch: { displayName?: string; avatarSeed?: number }): Promise<User> {
      const base = ports.getBase()
      const body = await send('/api/v1/me', { method: 'PATCH', auth: true, body: compact(patch) })
      if (!isRecord(body)) throw new ApiError('invalid_response', 'Profile was unreadable.', 200)
      const user = parseUser(body.user)
      updateCachedUser(user, base)
      return user
    },
    async snapshot(): Promise<Snapshot> {
      return parseSnapshot(await send('/api/v1/sync/snapshot', { auth: true }))
    },
    async putSnapshot(body: { baseRevision: number; schemaVersion: number; payload: Record<string, unknown>; checksum: string; deviceName: string; force?: boolean }): Promise<Snapshot> {
      const request = {
        baseRevision: body.baseRevision,
        schemaVersion: body.schemaVersion,
        payload: body.payload,
        checksum: body.checksum,
        deviceName: body.deviceName,
        ...(body.force ? { force: true } : {}),
      }
      return parseSnapshot(await send('/api/v1/sync/snapshot', { method: 'PUT', auth: true, body: request }))
    },
    async submitScore(input: ScoreInput): Promise<{ scoreId: string; improved: boolean }> {
      const body = await send('/api/v1/scores', { method: 'POST', auth: true, body: scoreBody(input) })
      if (!isRecord(body) || typeof body.scoreId !== 'string' || typeof body.improved !== 'boolean') {
        throw new ApiError('invalid_response', 'Score response was unreadable.', 200)
      }
      return { scoreId: body.scoreId, improved: body.improved }
    },
    async leaderboard(kind: 'daily' | 'classic' | 'streak', query: { date?: string; type?: string; difficulty?: string; limit?: number }): Promise<Leaderboard> {
      const params = new URLSearchParams()
      params.set('limit', String(query.limit ?? 50))
      if (kind === 'daily' && query.date) params.set('date', query.date)
      if (kind === 'classic') {
        params.set('type', query.type ?? 'Default9x9')
        params.set('difficulty', query.difficulty ?? 'Easy')
      }
      const authed = ports.getSession()?.baseUrl === ports.getBase()
      return parseLeaderboard(await send(`/api/v1/leaderboards/${kind}?${params.toString()}`, { auth: authed }))
    },
  }

  function updateCachedUser(user: User, base: string): void {
    const session = ports.getSession()
    if (!session || ports.getBase() !== base || session.baseUrl !== base || session.user.id !== user.id) {
      throw new ReauthError()
    }
    ports.setSession({ ...session, user })
  }

  async function saveAuth(path: string, body: Record<string, unknown>): Promise<Session> {
    const request = ++authRequest
    const base = ports.getBase()
    const response = await send(path, { method: 'POST', body })
    if (request !== authRequest) throw new ApiError('stale_auth', 'A newer account operation replaced this sign-in.', 0)
    if (ports.getBase() !== base) throw new ApiError('stale_origin', 'Server address changed before sign-in finished.', 0)
    const session = parseSession(response, base)
    if (request !== authRequest) throw new ApiError('stale_auth', 'A newer account operation replaced this sign-in.', 0)
    if (ports.getBase() !== base) throw new ApiError('stale_origin', 'Server address changed before sign-in finished.', 0)
    ports.setSession(session)
    return session
  }
}

async function fetchJson(base: string, path: string, init: { method?: string; body?: unknown; headers?: Headers }): Promise<{
  ok: boolean
  status: number
  body: unknown
  error: ApiError | null
  snapshot: Snapshot | null
}> {
  if (normalizeServerUrl(base) !== base) throw new ApiError('invalid_base', 'Server address is not a valid http(s) URL.', 0)
  let response: Response
  try {
    response = await fetch(`${base}${path}`, {
      method: init.method ?? 'GET',
      headers: init.headers ?? new Headers({ accept: 'application/json', ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}) }),
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    })
  } catch {
    throw new ApiError('network', 'Could not reach the server.', 0)
  }
  const text = await response.text()
  let body: unknown = null
  if (text) {
    try {
      body = JSON.parse(text) as unknown
    } catch {
      body = null
    }
  }
  const error = response.ok ? null : errorFrom(body, response.status)
  const snapshot = isRecord(body) ? snapshotOrNull(body.serverSnapshot) : null
  return { ok: response.ok, status: response.status, body, error, snapshot }
}

function errorFrom(body: unknown, status: number): ApiError {
  if (isRecord(body) && typeof body.error === 'string' && typeof body.message === 'string') return new ApiError(body.error, body.message, status)
  return new ApiError('http_error', 'The server rejected the request.', status)
}

function parseSession(body: unknown, baseUrl: string): Session {
  if (!isRecord(body) || typeof body.accessToken !== 'string' || typeof body.refreshToken !== 'string' || typeof body.expiresInSec !== 'number') {
    throw new ApiError('invalid_response', 'Sign-in response was unreadable.', 200)
  }
  const auth = body as unknown as AuthResponse
  return {
    accessToken: auth.accessToken,
    refreshToken: auth.refreshToken,
    expiresInSec: auth.expiresInSec,
    user: parseUser(body.user),
    expiresAt: Date.now() + auth.expiresInSec * 1000,
    baseUrl,
  }
}

function parseUser(value: unknown): User {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.displayName !== 'string' || typeof value.isGuest !== 'boolean') {
    throw new ApiError('invalid_response', 'Account profile was unreadable.', 200)
  }
  return {
    id: value.id,
    username: typeof value.username === 'string' ? value.username : null,
    displayName: value.displayName,
    avatarSeed: typeof value.avatarSeed === 'number' ? value.avatarSeed : 0,
    isGuest: value.isGuest,
    createdAt: typeof value.createdAt === 'string' ? value.createdAt : '',
    oidcLinked: value.oidcLinked === true,
    hasPassword: value.hasPassword === true,
  }
}

function parseSnapshot(value: unknown): Snapshot {
  const snapshot = snapshotOrNull(value)
  if (!snapshot) throw new ApiError('invalid_response', 'Cloud snapshot was unreadable.', 200)
  return snapshot
}

function snapshotOrNull(value: unknown): Snapshot | null {
  if (!isRecord(value) || typeof value.exists !== 'boolean' || typeof value.revision !== 'number' || typeof value.schemaVersion !== 'number') return null
  const payload = value.payload === null || isRecord(value.payload) ? value.payload as Record<string, unknown> | null : null
  if (value.payload !== null && payload === null) return null
  return {
    exists: value.exists,
    revision: value.revision,
    schemaVersion: value.schemaVersion,
    payload,
    checksum: typeof value.checksum === 'string' ? value.checksum : '',
    deviceName: typeof value.deviceName === 'string' ? value.deviceName : '',
    updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : null,
  }
}

function parseLeaderboard(value: unknown): Leaderboard {
  if (!isRecord(value) || !Array.isArray(value.entries) || typeof value.totalPlayers !== 'number' || typeof value.board !== 'string') {
    throw new ApiError('invalid_response', 'Leaderboard was unreadable.', 200)
  }
  return {
    board: value.board,
    entries: value.entries.map(parseEntry),
    myEntry: value.myEntry ? parseEntry(value.myEntry) : null,
    totalPlayers: value.totalPlayers,
    date: typeof value.date === 'string' ? value.date : undefined,
    type: typeof value.type === 'string' ? value.type : undefined,
    difficulty: typeof value.difficulty === 'string' ? value.difficulty : undefined,
  }
}

function parseEntry(value: unknown): Leaderboard['entries'][number] {
  if (!isRecord(value) || typeof value.rank !== 'number' || typeof value.userId !== 'string' || typeof value.displayName !== 'string') {
    throw new ApiError('invalid_response', 'Leaderboard entry was unreadable.', 200)
  }
  return {
    rank: value.rank,
    userId: value.userId,
    displayName: value.displayName,
    avatarSeed: typeof value.avatarSeed === 'number' ? value.avatarSeed : 0,
    durationMs: typeof value.durationMs === 'number' ? value.durationMs : 0,
    mistakes: typeof value.mistakes === 'number' ? value.mistakes : 0,
    hintsUsed: typeof value.hintsUsed === 'number' ? value.hintsUsed : 0,
    gamesCompleted: typeof value.gamesCompleted === 'number' ? value.gamesCompleted : 0,
    currentStreak: typeof value.currentStreak === 'number' ? value.currentStreak : 0,
    bestStreak: typeof value.bestStreak === 'number' ? value.bestStreak : 0,
    dailyStreak: typeof value.dailyStreak === 'number' ? value.dailyStreak : 0,
    completedAt: typeof value.completedAt === 'string' ? value.completedAt : null,
    isMe: value.isMe === true,
  }
}

function compact(values: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined && value !== ''))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
