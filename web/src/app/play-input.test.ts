import { describe, expect, it } from 'vitest'
import { createPlay } from '../engine/game.ts'
import { generatePuzzle } from '../engine/generator.ts'
import { emptyLibrary, saveLibrary, type StorageLike } from '../storage/persist.ts'
import { createStore } from './store.ts'

function memoryStorage(): StorageLike {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
  }
}

function playingStore(inputMethod: 'cell' | 'digit' = 'digit') {
  const generated = generatePuzzle('Default6x6', 'Easy', 23n)
  const game = createPlay({
    id: 'game',
    uid: 1,
    type: 'Default6x6',
    difficulty: 'Easy',
    givens: generated.puzzle,
    solution: generated.solution,
    now: 1_000,
  })
  const storage = memoryStorage()
  const library = emptyLibrary()
  library.games = [game]
  library.activeGameId = game.id
  library.nextUid = 2
  library.preferences = { ...library.preferences, inputMethod }
  saveLibrary(storage, library)
  const store = createStore(storage)
  const index = generated.puzzle.findIndex((value) => value === 0)
  const digit = generated.solution[index]!
  return { store, index, digit, given: generated.puzzle.findIndex((value) => value !== 0) }
}

function active(store: ReturnType<typeof createStore>) {
  const game = store.activeGame()
  if (!game) throw new Error('missing game')
  return game
}

describe('erase', () => {
  it('clears the selected filled cell in digit-first mode', () => {
    const { store, index, digit } = playingStore('digit')
    store.inputDigit(digit)
    store.select(index)
    expect(active(store).values[index]).toBe(digit)
    expect(active(store).selected).toBe(index)

    store.eraseCell()

    expect(active(store).values[index]).toBe(0)
    expect(store.getSnapshot().eraseArmed).toBe(false)
    store.undoMove()
    expect(active(store).values[index]).toBe(digit)
  })

  it('keeps erase mode armed while tapping later cells', () => {
    const { store, index, digit } = playingStore('digit')
    const second = active(store).values.findIndex((value, cell) => value === 0 && cell !== index)
    store.inputDigit(digit)
    store.select(second)
    expect(active(store).values[second]).toBe(digit)
    store.inputDigit(digit)
    store.select(null)
    store.eraseCell()
    expect(store.getSnapshot().eraseArmed).toBe(true)

    store.select(second)
    expect(active(store).values[second]).toBe(0)
    store.select(index)
    expect(store.getSnapshot().eraseArmed).toBe(true)
  })

  it('clears notes on the selected cell', () => {
    const { store, index, digit } = playingStore('cell')
    store.select(index)
    store.toggleNoteMode()
    store.inputDigit(digit)
    expect(active(store).notes[index]).not.toBe(0)
    store.eraseCell()
    expect(active(store).notes[index]).toBe(0)
    expect(active(store).values[index]).toBe(0)
  })

  it('does not erase givens and does not arm erase from the keyboard', () => {
    const { store, given } = playingStore('digit')
    const before = active(store).values[given]
    store.select(given)
    store.eraseCell()
    expect(active(store).values[given]).toBe(before)
    expect(store.getSnapshot().eraseArmed).toBe(true)

    store.eraseCell('keyboard')
    expect(store.getSnapshot().eraseArmed).toBe(true)
    store.eraseCell()
    expect(store.getSnapshot().eraseArmed).toBe(false)
  })

  it('clears the selected cell in cell-first mode', () => {
    const { store, index, digit } = playingStore('cell')
    store.select(index)
    store.inputDigit(digit)
    expect(active(store).values[index]).toBe(digit)
    store.eraseCell()
    expect(active(store).values[index]).toBe(0)
    expect(store.getSnapshot().eraseArmed).toBe(false)
  })
})
