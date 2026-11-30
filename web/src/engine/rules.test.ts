import { describe, expect, it } from 'vitest'
import { dailyStreak, difficultyForDate, seedForDate } from './daily.ts'
import { createPlay, enterDigit, erase, giveUp, hint, redo, restart, tick, toggleNotes, undo } from './game.ts'
import { generatePuzzle } from './generator.ts'
import { countSolutions } from './solver.ts'
import { boxId, GEOMETRIES } from './types.ts'

describe('box geometry', () => {
  it('uses Android box sizes', () => {
    expect(GEOMETRIES.Default6x6).toMatchObject({ size: 6, boxHeight: 2, boxWidth: 3 })
    expect(GEOMETRIES.Default9x9).toMatchObject({ size: 9, boxHeight: 3, boxWidth: 3 })
    expect(GEOMETRIES.Default12x12).toMatchObject({ size: 12, boxHeight: 3, boxWidth: 4 })
    expect(boxId(GEOMETRIES.Default6x6, 1, 3)).toBe(1)
    expect(boxId(GEOMETRIES.Default12x12, 3, 4)).toBe(4)
  })
})

describe('solver and generator', () => {
  it('rejects duplicate givens and counts an empty grid as ambiguous', () => {
    const givens = Array.from({ length: 36 }, () => 0)
    givens[0] = 1
    givens[1] = 1
    expect(countSolutions(givens, GEOMETRIES.Default6x6, { limit: 2 }).solutions).toBe(0)
    expect(countSolutions(Array.from({ length: 36 }, () => 0), GEOMETRIES.Default6x6, { limit: 2 }).solutions).toBe(2)
  })

  it('builds a unique solvable puzzle for each classic size', () => {
    for (const type of ['Default6x6', 'Default9x9', 'Default12x12'] as const) {
      const first = generatePuzzle(type, 'Easy', 42n)
      const second = generatePuzzle(type, 'Easy', 42n)
      expect(second.puzzle).toEqual(first.puzzle)
      expect(first.solution).toHaveLength(GEOMETRIES[type].size ** 2)
      expect(countSolutions(first.puzzle, GEOMETRIES[type], { limit: 2 }).solutions).toBe(1)
      expect(countSolutions(first.solution, GEOMETRIES[type], { limit: 2 }).solutions).toBe(1)
      first.puzzle.forEach((value, index) => {
        if (value !== 0) expect(value).toBe(first.solution[index])
      })
    }
  })
})

describe('daily contract', () => {
  it('matches the Android date seed and weekday difficulty', () => {
    expect(seedForDate('2026-11-28')).toBe(527933253063149331n)
    expect(seedForDate('2026-11-28')).toBe(seedForDate('2026-11-28'))
    const monday = '2026-11-23'
    const expected = ['Easy', 'Moderate', 'Moderate', 'Hard', 'Moderate', 'Hard', 'Moderate']
    expected.forEach((difficulty, index) => {
      const day = new Date(Date.UTC(2026, 10, 23 + index)).toISOString().slice(0, 10)
      expect(difficultyForDate(day)).toBe(difficulty)
      expect(day).toBe(index === 0 ? monday : day)
    })
    expect(difficultyForDate('2026-11-28')).toBe('Hard')
  })

  it('keeps a streak through yesterday and ignores bad dates', () => {
    expect(dailyStreak([], '2026-11-28')).toBe(0)
    expect(dailyStreak(['2026-11-28'], '2026-11-28')).toBe(1)
    expect(dailyStreak(['2026-11-27', '2026-11-26', '2026-11-25'], '2026-11-28')).toBe(3)
    expect(dailyStreak(['2026-11-28', '2026-11-26'], '2026-11-28')).toBe(1)
    expect(dailyStreak(['2026-11-26', '2026-11-25'], '2026-11-28')).toBe(0)
    expect(dailyStreak(['2026-11-28', '2026-11-27', 'not-a-date', '2026-11-29'], '2026-11-28')).toBe(2)
    expect(dailyStreak(['2026-12-31', '2026-12-30'], '2027-01-01')).toBe(2)
    expect(dailyStreak(['2024-03-01', '2024-02-29', '2024-02-28'], '2024-03-01')).toBe(3)
  })
})

describe('play rules', () => {
  const puzzle = generatePuzzle('Default6x6', 'Easy', 7n)
  const base = () => createPlay({
    id: 'game',
    uid: 1,
    type: 'Default6x6',
    difficulty: 'Easy',
    givens: puzzle.puzzle,
    solution: puzzle.solution,
    now: 1_000,
  })

  function conflictingPlacement(values: number[], givens: number[]): { index: number; digit: number } {
  for (let index = 0; index < values.length; index += 1) {
    if (givens[index] !== 0) continue
    const row = Math.floor(index / 6)
    for (let col = 0; col < 6; col += 1) {
      const digit = givens[row * 6 + col] ?? 0
      if (digit !== 0) return { index, digit }
    }
  }
  throw new Error('expected a row with a given and an empty cell')
}

function emptyIndex(values: number[]): number {
    const index = values.findIndex((value) => value === 0)
    if (index < 0) throw new Error('no empty cell')
    return index
  }

  it('places values, clears obsolete notes, and completes', () => {
    let state = toggleNotes(base())
    const index = emptyIndex(state.values)
    state = { ...state, selected: index }
    state = enterDigit(state, 1, 2_000, false)
    expect(state.notes[index]).not.toBe(0)
    state = toggleNotes(state)
    state = enterDigit(state, puzzle.solution[index]!, 3_000, false)
    expect(state.values[index]).toBe(puzzle.solution[index])
    expect(state.notes[index]).toBe(0)
    const row = Math.floor(index / 6)
    const peer = state.notes.slice(row * 6, row * 6 + 6).some((mask) => (mask & (1 << puzzle.solution[index]!)) !== 0)
    expect(peer).toBe(false)
  })

  it('undoes a move, refuses to undo a win, and blocks restart after a win', () => {
    let state = base()
    const index = emptyIndex(state.values)
    state = { ...state, selected: index }
    const before = state.values[index]
    state = enterDigit(state, puzzle.solution[index]!, 2_000, false)
    state = undo(state, 3_000)
    expect(state.values[index]).toBe(before)
    state = redo(state, 4_000)
    expect(state.values[index]).toBe(puzzle.solution[index])
    while (state.status !== 'won') {
      const next = state.values.findIndex((value, cell) => value !== state.solution[cell])
      state = { ...state, selected: next }
      state = hint(state, 5_000, false)
    }
    const finished = state.values.slice()
    expect(undo(state, 6_000).values).toEqual(finished)
    expect(restart(state, 7_000).status).toBe('won')
  })

  it('ends at the mistake limit and allows restart without undoing the ending', () => {
    let state = base()
    const move = conflictingPlacement(state.values, state.givens)
    for (let attempt = 0; attempt < 3; attempt += 1) {
      state = { ...state, selected: move.index }
      state = erase(state, 2_000 + attempt)
      state = enterDigit(state, move.digit, 3_000 + attempt, true)
    }
    expect(state.mistakes).toBeGreaterThanOrEqual(3)
    expect(state.status).toBe('mistakeLimit')
    const ended = state.values.slice()
    expect(undo(state, 9_000).values).toEqual(ended)
    const again = restart(state, 10_000)
    expect(again.status).toBe('playing')
    expect(again.mistakes).toBe(0)
    expect(again.values).toEqual(again.givens)
    expect(again.undo).toEqual([])
  })

  it('does not advance a paused or hidden-equivalent clock and restarts after give-up', () => {
    let state = base()
    expect(tick(state, 2_500, 2_000).elapsedMs).toBe(2_500)
    state = { ...state, status: 'paused' }
    expect(tick(state, 500, 2_000).elapsedMs).toBe(0)
    state = giveUp({ ...base(), elapsedMs: 1200 }, 2_000)
    expect(state.status).toBe('gaveUp')
    const restarted = restart(state, 3_000)
    expect(restarted.elapsedMs).toBe(0)
    expect(restarted.status).toBe('playing')
  })

  it('clears a repeated digit and does not roll hint or note counts back', () => {
    let state = base()
    const index = emptyIndex(state.values)
    state = { ...state, selected: index, elapsedMs: 1_000 }
    const answer = puzzle.solution[index]!
    state = enterDigit(state, answer, 2_000, false)
    state = enterDigit(state, answer, 3_000, false)
    expect(state.values[index]).toBe(0)
    state = toggleNotes(state)
    state = enterDigit(state, 1, 4_000, false)
    expect(state.notesTaken).toBe(1)
    expect(undo(state, 5_000).notesTaken).toBe(1)

    const hinted = hint({ ...base(), selected: index, elapsedMs: 1_000 }, 2_000, false)
    expect(hinted.hintsUsed).toBe(1)
    expect(hinted.elapsedMs).toBe(31_000)
    const undone = undo(hinted, 3_000)
    expect(undone.values[index]).toBe(0)
    expect(undone.hintsUsed).toBe(1)
    expect(undone.elapsedMs).toBe(31_000)
    expect(undone.mistakes).toBe(0)
  })

  it('uses the selected mistake mode and can keep the timer across restart', () => {
    const state = { ...base(), selected: emptyIndex(base().values) }
    const index = state.selected!
    const wrong = state.solution[index] === 1 ? 2 : 1
    expect(enterDigit(state, wrong, 2_000, true, 'off').mistakes).toBe(0)
    const marked = enterDigit(state, wrong, 2_000, true, 'solution')
    expect(marked.mistakes).toBe(1)
    expect(marked.status).toBe('playing')
    expect(marked.values[index]).toBe(wrong)
    const kept = restart({ ...giveUp(state, 3_000), elapsedMs: 4_000 }, 5_000, false)
    expect(kept.elapsedMs).toBe(4_000)
    expect(kept.mistakes).toBe(0)
    expect(kept.notesTaken).toBe(0)
    expect(kept.status).toBe('playing')
  })
})
