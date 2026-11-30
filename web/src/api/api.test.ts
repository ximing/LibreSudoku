import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildCloudPayload, readCloudPayload } from './payload.ts'
import { canonicalStringify, payloadChecksum, sha256Hex } from './codec.ts'
import { createApi, ReauthError } from './client.ts'
import { mergePendingScore, scoreBody, type PendingScore, type Session, type User } from './types.ts'
import { generatePuzzle } from '../engine/generator.ts'

const user: User = {
  id: '11111111-1111-4111-8111-111111111111',
  username: null,
  displayName: 'Ada',
  avatarSeed: 3,
  isGuest: true,
  createdAt: '2026-11-28T00:00:00.000Z',
  oidcLinked: false,
  hasPassword: false,
}

function session(patch: Partial<Session> = {}): Session {
  return {
    accessToken: 'access-1',
    refreshToken: 'refresh-1',
    expiresInSec: 900,
    expiresAt: Date.now() + 10 * 60_000,
    baseUrl: 'https://shudu.aimo.plus',
    user,
    ...patch,
  }
}

afterEach(() => { vi.unstubAllGlobals() })

describe('cloud serialization', () => {
  it('canonicalizes objects and hashes the payload that is uploaded', async () => {
    expect(canonicalStringify({ b: 1, a: { d: true, c: null } })).toBe('{"a":{"d":true},"b":1}')
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
    const generated = generatePuzzle('Default9x9', 'Easy', 2n)
    const payload = buildCloudPayload({
      games: [{
        uid: 2,
        type: 'Default9x9',
        difficulty: 'Easy',
        givens: generated.puzzle,
        solution: generated.solution,
        values: generated.puzzle,
        notes: Array.from({ length: 81 }, () => 0),
        elapsedMs: 2500,
        mistakes: 1,
        hintsUsed: 0,
        status: 'playing',
        startedAt: 1_700_000_000_000,
        updatedAt: 1_700_000_003_000,
        rawBoard: null,
        rawSaved: null,
      }],
      records: [],
      preserved: { folders: [], boards: [], savedGames: [], records: [] },
      dailyEntry: { dateIso: '2026-11-28', boardUid: 2 },
      dailyCompleted: ['2026-11-27', '2026-11-28'],
    })
    const read = readCloudPayload(payload)
    expect('error' in read).toBe(false)
    if ('error' in read) return
    expect(read.games[0]?.uid).toBe(2)
    expect(read.games[0]?.startedAt).toBe(1_700_000_000_000)
    expect(read.games[0]?.updatedAt).toBe(1_700_000_003_000)
    expect(read.dailyEntry).toEqual({ dateIso: '2026-11-28', boardUid: 2 })
    expect(await payloadChecksum(payload)).toBe(await sha256Hex(canonicalStringify(payload)))
    expect(read.games[0]!.givens).toEqual(generated.puzzle)
  })

  it('preserves invalid or orphaned cloud records instead of importing or dropping them', () => {
    const generated = generatePuzzle('Default6x6', 'Easy', 14n)
    const valid = buildCloudPayload({
      games: [{
        uid: 2, type: 'Default6x6', difficulty: 'Easy', givens: generated.puzzle, solution: generated.solution,
        values: generated.puzzle, notes: Array.from({ length: 36 }, () => 0), elapsedMs: 0, mistakes: 0,
        hintsUsed: 0, status: 'playing', startedAt: 1_000, updatedAt: 1_000, rawBoard: null, rawSaved: null,
      }],
      records: [], preserved: { folders: [], boards: [], savedGames: [], records: [] }, dailyEntry: null, dailyCompleted: [],
    })
    const boards = valid.boards as Array<Record<string, unknown>>
    const savedGames = valid.savedGames as Array<Record<string, unknown>>
    const read = readCloudPayload({
      ...valid,
      boards: [{ ...boards[0], solvedBoard: '1'.repeat(36) }],
      savedGames: [...savedGames, { uid: 99, currentBoard: '', notes: '' }],
    })
    expect('error' in read).toBe(false)
    if ('error' in read) return
    expect(read.games).toEqual([])
    expect(read.preserved.boards).toHaveLength(1)
    expect(read.preserved.savedGames).toHaveLength(2)
  })

  it('omits dailyDate except on daily scores and coerces short durations', () => {
    expect(scoreBody({
      boardHash: 'abc',
      gameType: 'Default9x9',
      difficulty: 'Easy',
      durationMs: 20,
      mistakes: 1,
      hintsUsed: 0,
      isDaily: false,
    })).toEqual({
      boardHash: 'abc',
      gameType: 'Default9x9',
      difficulty: 'Easy',
      durationMs: 1000,
      mistakes: 1,
      hintsUsed: 0,
      isDaily: false,
    })
    const daily = scoreBody({
      boardHash: 'abc',
      gameType: 'Default9x9',
      difficulty: 'Hard',
      durationMs: 4000,
      mistakes: 0,
      hintsUsed: 1,
      isDaily: true,
      dailyDate: '2026-11-28',
      statsSummary: { gamesCompleted: 2, currentStreak: 2, bestStreak: 1, dailyStreak: 2 },
    })
    expect(daily.dailyDate).toBe('2026-11-28')
    expect(daily.statsSummary).toMatchObject({ bestStreak: 2 })
    expect(Object.keys(daily).sort()).toEqual(['boardHash', 'dailyDate', 'difficulty', 'durationMs', 'gameType', 'hintsUsed', 'isDaily', 'mistakes', 'statsSummary'])
  })

  it('keeps the better queued score and separates daily from classic', () => {
    const score: PendingScore = {
      ownerId: 'user-1',
      boardHash: 'hash',
      gameType: 'Default9x9',
      difficulty: 'Easy',
      durationMs: 5_000,
      mistakes: 1,
      hintsUsed: 2,
      isDaily: false,
      statsSummary: { gamesCompleted: 1, currentStreak: 1, bestStreak: 1, dailyStreak: 0 },
    }
    expect(mergePendingScore([score], { ...score, durationMs: 9_000 })[0]?.durationMs).toBe(5_000)
    expect(mergePendingScore([score], { ...score, durationMs: 4_000, mistakes: 3 })[0]).toMatchObject({ durationMs: 4_000, mistakes: 3 })
    expect(mergePendingScore([score], { ...score, durationMs: 5_000, mistakes: 0 })[0]?.mistakes).toBe(0)
    const daily = mergePendingScore([score], { ...score, isDaily: true, dailyDate: '2026-11-28', durationMs: 8_000 })
    expect(daily).toHaveLength(2)
    const replaced = mergePendingScore([score], {
      ...score,
      durationMs: 9_000,
      statsSummary: { gamesCompleted: 4, currentStreak: 2, bestStreak: 2, dailyStreak: 1 },
    })
    expect(replaced[0]?.statsSummary?.gamesCompleted).toBe(4)
    expect(replaced[0]?.durationMs).toBe(5_000)
  })
})

describe('auth client', () => {
  it('refreshes once for parallel unauthorized calls and replaces both tokens', async () => {
    let current = session()
    let refreshes = 0
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).endsWith('/api/v1/auth/refresh')) {
        refreshes += 1
        await new Promise((resolve) => setTimeout(resolve, 20))
        return json({ accessToken: 'access-2', refreshToken: 'refresh-2', expiresInSec: 900, user })
      }
      const headers = new Headers(init?.headers)
      if (headers.get('authorization') === 'Bearer access-1') return json({ error: 'unauthorized', message: 'expired' }, 401)
      return json({ user })
    }))
    const api = createApi({
      getBase: () => 'https://shudu.aimo.plus',
      getSession: () => current,
      setSession: (next) => { current = next ?? current },
    })
    await Promise.all([api.profile(), api.profile()])
    expect(refreshes).toBe(1)
    expect(current.accessToken).toBe('access-2')
    expect(current.refreshToken).toBe('refresh-2')
  })

  it('forces reauthentication when refresh is rejected', async () => {
    let current: Session | null = session()
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (String(url).endsWith('/api/v1/auth/refresh')) return json({ error: 'invalid_refresh_token', message: 'Refresh token is invalid or expired' }, 401)
      return json({ error: 'unauthorized', message: 'expired' }, 401)
    }))
    const api = createApi({
      getBase: () => 'https://shudu.aimo.plus',
      getSession: () => current,
      setSession: (next) => { current = next },
    })
    await expect(api.profile()).rejects.toBeInstanceOf(ReauthError)
    expect(current).toBeNull()
  })

  it('does not store refreshed tokens after the server address changes', async () => {
    let current: Session | null = session()
    let base = 'https://shudu.aimo.plus'
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (String(url).endsWith('/api/v1/auth/refresh')) {
        base = 'http://localhost:3020'
        return json({ accessToken: 'other-access', refreshToken: 'other-refresh', expiresInSec: 900, user })
      }
      return json({ error: 'unauthorized', message: 'expired' }, 401)
    }))
    const api = createApi({
      getBase: () => base,
      getSession: () => current,
      setSession: (next) => { current = next },
    })
    await expect(api.profile()).rejects.toMatchObject({ code: 'stale_origin' })
    expect(current?.accessToken).toBe('access-1')
    expect(current?.refreshToken).toBe('refresh-1')
  })

  it('does not restore a session that was signed out while refresh was running', async () => {
    let current: Session | null = session()
    let releaseRefresh: (() => void) | undefined
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (String(url).endsWith('/api/v1/auth/refresh')) {
        await new Promise<void>((resolve) => { releaseRefresh = resolve })
        return json({ accessToken: 'access-2', refreshToken: 'refresh-2', expiresInSec: 900, user })
      }
      return json({ error: 'unauthorized', message: 'expired' }, 401)
    }))
    const api = createApi({
      getBase: () => 'https://shudu.aimo.plus',
      getSession: () => current,
      setSession: (next) => { current = next },
    })
    const request = api.profile()
    await vi.waitFor(() => expect(releaseRefresh).toBeTypeOf('function'))
    current = null
    releaseRefresh?.()
    await expect(request).rejects.toBeInstanceOf(ReauthError)
    expect(current).toBeNull()
  })

  it('keeps the newest sign-in when an older login finishes last', async () => {
    let current: Session | null = null
    const other = { ...user, id: 'user-b', displayName: 'Bee' }
    let releaseFirst: (() => void) | undefined
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { username: string }
      if (body.username === 'first') {
        await new Promise<void>((resolve) => { releaseFirst = resolve })
        return json({ accessToken: 'access-a', refreshToken: 'refresh-a', expiresInSec: 900, user })
      }
      return json({ accessToken: 'access-b', refreshToken: 'refresh-b', expiresInSec: 900, user: other })
    }))
    const api = createApi({ getBase: () => 'https://shudu.aimo.plus', getSession: () => current, setSession: (next) => { current = next } })
    const first = api.login('first', 'password')
    const second = api.login('second', 'password')
    await second
    expect(current).toMatchObject({ user: { id: 'user-b' } })
    releaseFirst?.()
    await expect(first).rejects.toMatchObject({ code: 'stale_auth' })
    expect(current).toMatchObject({ accessToken: 'access-b' })
  })

  it('does not switch an authorized request to another account while freshness is checked', async () => {
    let current: Session | null = session()
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const api = createApi({ getBase: () => 'https://shudu.aimo.plus', getSession: () => current, setSession: (next) => { current = next } })
    const request = api.submitScore({ boardHash: 'hash', gameType: 'Default9x9', difficulty: 'Easy', durationMs: 2_000, mistakes: 0, hintsUsed: 0, isDaily: false })
    current = session({ accessToken: 'access-b', refreshToken: 'refresh-b', user: { ...user, id: 'user-b' } })
    await expect(request).rejects.toBeInstanceOf(ReauthError)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('does not apply a slow profile response to a different account', async () => {
    let current: Session | null = session()
    let releaseProfile: (() => void) | undefined
    vi.stubGlobal('fetch', vi.fn(async () => {
      await new Promise<void>((resolve) => { releaseProfile = resolve })
      return json({ user: { ...user, displayName: 'Wrong account name' } })
    }))
    const api = createApi({ getBase: () => 'https://shudu.aimo.plus', getSession: () => current, setSession: (next) => { current = next } })
    const request = api.updateProfile({ displayName: 'Ada new' })
    await vi.waitFor(() => expect(releaseProfile).toBeTypeOf('function'))
    current = session({ accessToken: 'access-b', refreshToken: 'refresh-b', user: { ...user, id: 'user-b', displayName: 'Bee' } })
    releaseProfile?.()
    await expect(request).rejects.toBeInstanceOf(ReauthError)
    expect(current?.user.displayName).toBe('Bee')
  })

  it('clears the local session when logout cannot reach the server', async () => {
    let current: Session | null = session()
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') }))
    const api = createApi({
      getBase: () => current?.baseUrl ?? 'https://shudu.aimo.plus',
      getSession: () => current,
      setSession: (next) => { current = next },
    })
    await expect(api.logout()).resolves.toMatch(/network logout/i)
    expect(current).toBeNull()
  })

  it('surfaces a revision conflict without applying it', async () => {
    const current = session()
    const serverSnapshot = {
      exists: true,
      revision: 4,
      schemaVersion: 1,
      payload: { boards: [], savedGames: [], records: [], folders: [] },
      checksum: 'abc',
      deviceName: 'phone',
      updatedAt: '2026-11-28T00:00:00.000Z',
    }
    vi.stubGlobal('fetch', vi.fn(async () => json({
      error: 'revision_conflict',
      message: 'A newer cloud save exists',
      serverSnapshot,
    }, 409)))
    const api = createApi({
      getBase: () => current.baseUrl,
      getSession: () => current,
      setSession: () => undefined,
    })
    await expect(api.putSnapshot({
      baseRevision: 1,
      schemaVersion: 1,
      payload: { boards: [] },
      checksum: 'def',
      deviceName: 'LibreSudoku Web',
    })).rejects.toMatchObject({ code: 'revision_conflict', serverSnapshot })
  })
})

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

describe('web OIDC API', () => {
  it('only enables browser login when the server explicitly supports it', async () => {
    const api = createApi({ getBase: () => session().baseUrl, getSession: () => null, setSession: () => {} })
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ enabled: true })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ enabled: true, webEnabled: true })))
    vi.stubGlobal('fetch', fetcher)
    expect(await api.oidcEnabled()).toBe(false)
    expect(await api.oidcEnabled()).toBe(true)
  })
  it('uses authenticated binding and exchanges the ticket into the normal session', async () => {
    let current: Session | null = session()
    const api = createApi({ getBase: () => session().baseUrl, getSession: () => current, setSession: next => { current = next } })
    const authorizeUrl = `https://identity.test/authorize?state=${'s'.repeat(43)}`
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ authorizeUrl })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ...session(), user: { ...user, isGuest: false, oidcLinked: true } })))
    vi.stubGlobal('fetch', fetcher)
    expect(await api.startOidc('c'.repeat(43), session().baseUrl, 'bind')).toBe(authorizeUrl)
    const [startUrl, startInit] = fetcher.mock.calls[0]!
    expect(startUrl).toContain('/web/start')
    expect(startInit.headers.get('authorization')).toBe('Bearer access-1')
    expect(JSON.parse(startInit.body)).toMatchObject({ mode: 'bind', origin: session().baseUrl })
    await api.exchangeOidc('t'.repeat(43), 'v'.repeat(43))
    expect(current?.user.oidcLinked).toBe(true)
    expect(fetcher.mock.calls[1]![0]).toContain('/web/exchange')
  })
})
