import { afterEach, describe, expect, it, vi } from 'vitest'
import { payloadChecksum, sha256Hex } from '../api/codec.ts'
import { buildCloudPayload, emptyPreserved, gameFields } from '../api/payload.ts'
import type { PendingScore, Session, User } from '../api/types.ts'
import { boardToString } from '../engine/codec.ts'
import { createPlay } from '../engine/game.ts'
import { generatePuzzle } from '../engine/generator.ts'
import { emptyLibrary, saveLibrary, type Library, type StorageLike } from '../storage/persist.ts'
import { createStore } from './store.ts'

const base = 'https://shudu.aimo.plus'

function user(id: string, displayName = id): User {
  return { id, username: id, displayName, avatarSeed: 0, isGuest: false, createdAt: '', oidcLinked: false, hasPassword: true }
}

function sessionFor(account: User): Session {
  return { accessToken: `access-${account.id}`, refreshToken: `refresh-${account.id}`, expiresInSec: 900, expiresAt: Date.now() + 600_000, baseUrl: base, user: account }
}

function seeded(patch: Partial<Library>): StorageLike {
  const values = new Map<string, string>()
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) } }
  saveLibrary(storage, { ...emptyLibrary(), ...patch })
  return storage
}

function emptyPayload(): Record<string, unknown> {
  return buildCloudPayload({ games: [], records: [], preserved: emptyPreserved(), dailyEntry: null, dailyCompleted: [] })
}

function cloudSnapshot(payload: Record<string, unknown>, checksum: string, revision = 1): Record<string, unknown> {
  return { exists: true, revision, schemaVersion: 1, payload, checksum, deviceName: 'test', updatedAt: null }
}

function missingSnapshot(): Record<string, unknown> {
  return { exists: false, revision: 0, schemaVersion: 1, payload: null, checksum: '', deviceName: '', updatedAt: null }
}

function score(ownerId: string, boardHash: string, durationMs = 5_000): PendingScore {
  return { ownerId, boardHash, gameType: 'Default6x6', difficulty: 'Easy', durationMs, mistakes: 0, hintsUsed: 0, isDaily: false }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}

afterEach(() => { vi.unstubAllGlobals() })

describe('account-bound cloud operations', () => {
  it('does not restore a slow snapshot into a newer account', async () => {
    const a = user('a')
    const b = user('b')
    const generated = generatePuzzle('Default6x6', 'Easy', 21n)
    const game = createPlay({ id: 'a-game', uid: 8, type: 'Default6x6', difficulty: 'Easy', givens: generated.puzzle, solution: generated.solution, now: 1_000 })
    const aPayload = buildCloudPayload({ games: [gameFields(game, null, null)], records: [], preserved: emptyPreserved(), dailyEntry: null, dailyCompleted: [] })
    const remoteA = cloudSnapshot(aPayload, await payloadChecksum(aPayload), 7)
    const snapshotA = deferred<Response>()
    const pushed: Array<Record<string, unknown>> = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const path = new URL(String(url)).pathname
      const method = init?.method ?? 'GET'
      if (path === '/api/v1/sync/snapshot' && method === 'GET') {
        return new Headers(init?.headers).get('authorization') === 'Bearer access-a' ? snapshotA.promise : json(missingSnapshot())
      }
      if (path === '/api/v1/auth/login') return json({ accessToken: 'access-b', refreshToken: 'refresh-b', expiresInSec: 900, user: b })
      if (path === '/api/v1/sync/snapshot' && method === 'PUT') {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>
        pushed.push(body)
        return json(cloudSnapshot(body.payload as Record<string, unknown>, String(body.checksum)))
      }
      throw new Error(`Unexpected ${method} ${path}`)
    }))
    const store = createStore(seeded({ session: sessionFor(a) }))
    const syncingA = store.syncNow()
    await vi.waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1))
    const loggingInB = store.login('b', 'password')
    await vi.waitFor(() => expect(store.getSnapshot().session?.user.id).toBe('b'))
    snapshotA.resolve(json(remoteA))
    await Promise.all([syncingA, loggingInB])
    expect(store.getSnapshot().games).toEqual([])
    expect(pushed).toHaveLength(1)
    expect(pushed[0]?.payload).toEqual(emptyPayload())
  })

  it('rejects an existing cloud payload without a checksum', async () => {
    const a = user('a')
    vi.stubGlobal('fetch', vi.fn(async () => json(cloudSnapshot(emptyPayload(), ''))))
    const store = createStore(seeded({ session: sessionFor(a) }))
    await store.syncNow()
    expect(store.getSnapshot().syncError).toMatch(/checksum/i)
    expect(store.getSnapshot().syncRevision).toBe(0)
  })

  it('keeps local changes dirty when they happen during an upload', async () => {
    const a = user('a')
    const upload = deferred<Response>()
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const path = new URL(String(url)).pathname
      const method = init?.method ?? 'GET'
      if (path === '/api/v1/sync/snapshot' && method === 'GET') return json(missingSnapshot())
      if (path === '/api/v1/sync/snapshot' && method === 'PUT') return upload.promise
      throw new Error(`Unexpected ${method} ${path}`)
    }))
    const store = createStore(seeded({ session: sessionFor(a) }))
    const syncing = store.syncNow()
    await vi.waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalledTimes(2))
    const generated = generatePuzzle('Default6x6', 'Easy', 22n)
    expect(await store.importPuzzle(JSON.stringify({ type: 'Default6x6', puzzle: boardToString(generated.puzzle), solution: boardToString(generated.solution) }))).toBeNull()
    upload.resolve(json(cloudSnapshot(emptyPayload(), await payloadChecksum(emptyPayload()))))
    await syncing
    expect(store.getSnapshot().syncRevision).toBe(1)
    expect(store.getSnapshot().dirty).toBe(true)
  })

  it('stops an old account queue at sign-out instead of submitting it as the new account', async () => {
    const a = user('a')
    const b = user('b')
    const firstScore = deferred<Response>()
    const submissions: Array<{ authorization: string | null; boardHash: string }> = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const path = new URL(String(url)).pathname
      const method = init?.method ?? 'GET'
      const authorization = new Headers(init?.headers).get('authorization')
      if (path === '/api/v1/sync/snapshot' && method === 'GET') {
        if (authorization === 'Bearer access-a') {
          const payload = emptyPayload()
          return json(cloudSnapshot(payload, await payloadChecksum(payload)))
        }
        return json(missingSnapshot())
      }
      if (path === '/api/v1/auth/logout') return json({ status: 'ok' })
      if (path === '/api/v1/auth/login') return json({ accessToken: 'access-b', refreshToken: 'refresh-b', expiresInSec: 900, user: b })
      if (path === '/api/v1/sync/snapshot' && method === 'PUT') {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>
        return json(cloudSnapshot(body.payload as Record<string, unknown>, String(body.checksum)))
      }
      if (path === '/api/v1/scores') {
        const body = JSON.parse(String(init?.body)) as { boardHash: string }
        submissions.push({ authorization, boardHash: body.boardHash })
        if (submissions.length === 1) return firstScore.promise
        return json({ scoreId: `score-${submissions.length}`, improved: true })
      }
      throw new Error(`Unexpected ${method} ${path}`)
    }))
    const store = createStore(seeded({
      session: sessionFor(a),
      syncRevision: 1,
      scoreOwnerId: 'a',
      pendingScores: [score('a', 'a-1'), score('a', 'a-2'), score('b', 'b-1')],
    }))
    const syncingA = store.syncNow()
    await vi.waitFor(() => expect(submissions).toHaveLength(1))
    await store.logout()
    expect(store.getSnapshot().syncRevision).toBe(0)
    expect(store.getSnapshot().notice).toBe('Signed out.')
    const loggingInB = store.login('b', 'password')
    await vi.waitFor(() => expect(store.getSnapshot().session?.user.id).toBe('b'))
    firstScore.resolve(json({ scoreId: 'score-1', improved: true }))
    await Promise.all([syncingA, loggingInB])
    expect(submissions).toEqual([
      { authorization: 'Bearer access-a', boardHash: 'a-1' },
      { authorization: 'Bearer access-b', boardHash: 'b-1' },
    ])
    expect(store.getSnapshot().pendingScores.map((item) => item.boardHash)).toEqual(['a-2'])
  })
})

describe('pending score delivery', () => {
  it('serializes flushes and submits a replacement instead of deleting it with the old entry', async () => {
    const a = user('a')
    const generated = generatePuzzle('Default6x6', 'Easy', 23n)
    const boardHash = await sha256Hex(`Default6x6:${boardToString(generated.puzzle)}`)
    const firstScore = deferred<Response>()
    const submissions: Array<{ durationMs: number }> = []
    let active = 0
    let maxActive = 0
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const path = new URL(String(url)).pathname
      const method = init?.method ?? 'GET'
      if (path === '/api/v1/sync/snapshot' && method === 'GET') {
        const payload = emptyPayload()
        return json(cloudSnapshot(payload, await payloadChecksum(payload)))
      }
      if (path === '/api/v1/scores') {
        active += 1
        maxActive = Math.max(maxActive, active)
        const body = JSON.parse(String(init?.body)) as { durationMs: number }
        submissions.push(body)
        if (submissions.length === 1) {
          const response = await firstScore.promise
          active -= 1
          return response
        }
        active -= 1
        return json({ scoreId: 'score-2', improved: true })
      }
      throw new Error(`Unexpected ${method} ${path}`)
    }))
    const store = createStore(seeded({ session: sessionFor(a), syncRevision: 1, scoreOwnerId: 'a', pendingScores: [score('a', boardHash, 9_000)] }))
    const syncing = store.syncNow()
    await vi.waitFor(() => expect(submissions).toHaveLength(1))
    expect(await store.importPuzzle(JSON.stringify({ type: 'Default6x6', puzzle: boardToString(generated.puzzle), solution: boardToString(generated.solution) }))).toBeNull()
    store.updatePreferences({ inputMethod: 'cell' })
    for (let index = 0; index < generated.puzzle.length; index += 1) {
      if (generated.puzzle[index] !== 0) continue
      store.select(index)
      store.inputDigit(generated.solution[index]!)
    }
    await vi.waitFor(() => expect(store.getSnapshot().pendingScores[0]?.durationMs).toBe(0))
    firstScore.resolve(json({ scoreId: 'score-1', improved: false }))
    await syncing
    expect(submissions.map((item) => item.durationMs)).toEqual([9_000, 1_000])
    expect(maxActive).toBe(1)
    expect(store.getSnapshot().pendingScores).toEqual([])
  })
})

describe('leaderboard failures', () => {
  it('does not show the previous filter data after a failed request', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (String(url).includes('/leaderboards/daily')) return json({ board: 'daily', entries: [{ rank: 1, userId: 'a', displayName: 'A' }], myEntry: null, totalPlayers: 1 })
      return json({ error: 'http_error', message: 'Leaderboard unavailable' }, 500)
    }))
    const store = createStore(seeded({}))
    await store.loadLeaderboard({ kind: 'daily' })
    expect(store.getSnapshot().leaderboard.data?.entries).toHaveLength(1)
    await store.loadLeaderboard({ kind: 'classic' })
    expect(store.getSnapshot().leaderboard.error).toBe('Leaderboard unavailable')
    expect(store.getSnapshot().leaderboard.data).toBeNull()
  })
})
