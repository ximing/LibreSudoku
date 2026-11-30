import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { resolve } from '@rabjs/react'
import { afterEach, describe, expect, it } from 'vitest'
import { createStore } from '../app/store.ts'
import { I18nService } from '../i18n/index.ts'
import { boardToString } from '../engine/codec.ts'
import { generatePuzzle } from '../engine/generator.ts'
import type { StorageLike } from '../storage/persist.ts'
import { App } from './App.tsx'

function memory(): StorageLike {
  const values = new Map<string, string>()
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value) },
  }
}

afterEach(cleanup)

describe('board interaction', () => {
  it('enters a digit on an empty cell', async () => {
    const puzzle = generatePuzzle('Default6x6', 'Easy', 11n)
    const store = createStore(memory())
    const error = await store.importPuzzle(JSON.stringify({
      type: 'Default6x6',
      puzzle: boardToString(puzzle.puzzle, '.'),
      solution: boardToString(puzzle.solution),
    }))
    expect(error).toBeNull()
    const user = userEvent.setup()
    render(<App store={store} />)
    const index = puzzle.puzzle.indexOf(0)
    const digit = puzzle.solution[index] ?? 1
    const empty = screen.getAllByRole('gridcell').find((cell) => cell.getAttribute('aria-label')?.includes('empty'))
    expect(empty).toBeTruthy()
    await user.click(screen.getByRole('button', { name: `Choose ${digit}` }))
    await user.click(empty!)
    expect(empty).toHaveAttribute('aria-label', expect.stringContaining(String(digit)))
  })

  it('switches between English and Chinese', async () => {
    resolve(I18nService).setLocale('en')
    const user = userEvent.setup()
    render(<App store={createStore(memory())} />)

    await user.click(screen.getByRole('button', { name: 'Switch language' }))
    expect(screen.getByRole('heading', { name: '选择你的挑战' })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: '开始游戏' })).not.toHaveLength(0)

    await user.click(screen.getByRole('button', { name: '切换语言' }))
    expect(screen.getByRole('heading', { name: 'Choose your challenge' })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Start puzzle' })).not.toHaveLength(0)
  })
})
