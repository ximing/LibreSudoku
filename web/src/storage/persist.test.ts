import { describe, expect, it } from 'vitest'
import { createPlay } from '../engine/game.ts'
import { generatePuzzle } from '../engine/generator.ts'
import { emptyLibrary, loadLibrary, parseLibrary, saveLibrary, type StorageLike } from './persist.ts'

function memory(): StorageLike & { raw: string | null } {
  const box = { raw: null as string | null }
  return {
    get raw() { return box.raw },
    set raw(value: string | null) { box.raw = value },
    getItem: () => box.raw,
    setItem: (_key, value) => { box.raw = value },
  }
}

describe('local persistence', () => {
  it('keeps a saved game and ignores corrupt or foreign versions', () => {
    const storage = memory()
    const puzzle = generatePuzzle('Default9x9', 'Easy', 3n)
    const game = createPlay({
      id: 'keep',
      uid: 4,
      type: 'Default9x9',
      difficulty: 'Easy',
      givens: puzzle.puzzle,
      solution: puzzle.solution,
      now: 50,
      dailyDate: '2026-11-28',
    })
    const loaded = loadLibrary(storage)
    loaded.games = [game]
    loaded.activeGameId = game.id
    loaded.deviceKey = 'device-key-value-123'
    expect(saveLibrary(storage, loaded)).toBe(true)
    const again = loadLibrary(storage)
    expect(again.games[0]?.id).toBe('keep')
    expect(again.games[0]?.dailyDate).toBe('2026-11-28')
    expect(again.deviceKey).toBe('device-key-value-123')

    storage.setItem('libresudoku.v1', '{')
    expect(loadLibrary(storage).games).toEqual([])
    storage.setItem('libresudoku.v1', JSON.stringify({ version: 1, games: [{ id: 'bad' }], deviceKey: 'device-key-value-123' }))
    const partial = loadLibrary(storage)
    expect(partial.games).toEqual([])
    expect(partial.deviceKey).toBe('device-key-value-123')
    storage.setItem('libresudoku.v1', JSON.stringify({ version: 9, games: [game] }))
    expect(loadLibrary(storage).games).toEqual([])
  })

  it('sanitizes malformed games and coalesces duplicate pending scores per owner', () => {
    const puzzle = generatePuzzle('Default6x6', 'Easy', 13n)
    const game = createPlay({ id: 'valid', uid: 4, type: 'Default6x6', difficulty: 'Easy', givens: puzzle.puzzle, solution: puzzle.solution, now: 50 })
    const badSolution = puzzle.solution.slice()
    badSolution[0] = badSolution[1]!
    const pending = {
      ownerId: 'a', boardHash: 'hash', gameType: 'Default6x6', difficulty: 'Easy', durationMs: 9_000,
      mistakes: 0, hintsUsed: 0, isDaily: false,
    }
    const parsed = parseLibrary({
      ...emptyLibrary(),
      version: 1,
      games: [
        { ...game, selected: 1.5, undo: [{ values: [12, ...game.values.slice(1)], notes: game.notes }] },
        { ...game, id: 'invalid', uid: 5, solution: badSolution },
      ],
      records: [{ boardUid: 9, type: 'Default6x6', difficulty: 'Easy', completedAt: 1_000, timeMs: 2_000, mistakes: 0, hintsUsed: 0 }],
      nextUid: 1,
      pendingScores: [
        pending,
        { ...pending, durationMs: 4_000 },
        { ...pending, ownerId: 'b', durationMs: 8_000 },
        { ...pending, boardHash: 'bad-daily', isDaily: true, dailyDate: '2026-02-30' },
      ],
    })
    expect(parsed.games.map((item) => item.id)).toEqual(['valid'])
    expect(parsed.games[0]?.selected).toBeNull()
    expect(parsed.games[0]?.undo).toEqual([])
    expect(parsed.nextUid).toBe(10)
    expect(parsed.pendingScores).toHaveLength(2)
    expect(parsed.pendingScores.find((item) => item.ownerId === 'a')?.durationMs).toBe(4_000)
    expect(parsed.pendingScores.find((item) => item.ownerId === 'b')?.durationMs).toBe(8_000)
  })
})
