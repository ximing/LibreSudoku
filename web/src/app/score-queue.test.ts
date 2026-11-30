import { describe, expect, it, vi } from 'vitest'
import { boardToString } from '../engine/codec.ts'
import { generatePuzzle } from '../engine/generator.ts'
import type { StorageLike } from '../storage/persist.ts'
import { createStore } from './store.ts'

function memory(): StorageLike {
  const values = new Map<string, string>()
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value) },
  }
}

describe('score queue', () => {
  it('does not queue or send a win that happens while signed out', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const store = createStore(memory())
    const puzzle = generatePuzzle('Default6x6', 'Easy', 9n)
    expect(await store.importPuzzle(JSON.stringify({
      type: 'Default6x6',
      puzzle: boardToString(puzzle.puzzle, '.'),
      solution: boardToString(puzzle.solution),
    }))).toBeNull()
    const size = puzzle.solution.length
    for (let index = 0; index < size; index += 1) {
      const game = store.getSnapshot().games[0]
      if (!game || game.values[index] === game.solution[index]) continue
      store.select(index)
      store.useHint()
    }
    const finished = store.getSnapshot().games[0]
    expect(finished?.status).toBe('won')
    expect(store.getSnapshot().pendingScores).toEqual([])
    expect(fetchMock).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('does not add a puzzle after its import dialog is cancelled', async () => {
    const store = createStore(memory())
    const puzzle = generatePuzzle('Default6x6', 'Easy', 12n)
    store.openImport()
    const importing = store.importPuzzle(JSON.stringify({
      type: 'Default6x6',
      puzzle: boardToString(puzzle.puzzle, '.'),
      solution: boardToString(puzzle.solution),
    }))
    store.dismissDialog()
    expect(await importing).toBeNull()
    expect(store.getSnapshot().games).toEqual([])
  })
})
