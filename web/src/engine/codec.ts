import { geometryOf, type GameType } from './types.ts'

const RADIX = 13

export function digitToChar(digit: number): string {
  if (digit < 0 || digit >= RADIX || !Number.isInteger(digit)) throw new Error('Digit is out of range')
  return digit.toString(RADIX)
}

export function charToDigit(char: string): number | null {
  if (char.length !== 1) return null
  const digit = Number.parseInt(char, RADIX)
  if (!Number.isInteger(digit) || digit < 0 || digit >= RADIX) return null
  return digit
}

export function boardToString(values: readonly number[], empty = '0'): string {
  let text = ''
  for (const value of values) {
    text += value === 0 ? empty : digitToChar(value)
  }
  return text
}

export function stringToBoard(text: string, size: number): number[] | null {
  const compact = text.trim()
  if (compact.length !== size * size) return null
  const values: number[] = []
  for (const char of compact) {
    if (char === '.' || char === '-' || char === '_' || char === '0') {
      values.push(0)
      continue
    }
    const digit = charToDigit(char.toLowerCase())
    if (digit === null || digit > size) return null
    values.push(digit)
  }
  return values
}

/** Accepts a bare board, line-oriented text, or a JSON object. */
export function parsePuzzleText(text: string): { type: GameType; puzzle: number[]; solution: number[] | null } | { error: string } {
  const trimmed = text.trim()
  if (!trimmed) return { error: 'Paste a puzzle before importing.' }
  if (trimmed.startsWith('{')) {
    try {
      const body = JSON.parse(trimmed) as Record<string, unknown>
      if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Puzzle JSON must be an object.' }
      const type = body.type
      if (type !== 'Default6x6' && type !== 'Default9x9' && type !== 'Default12x12') {
        return { error: 'Type must be Default6x6, Default9x9, or Default12x12.' }
      }
      if (typeof body.puzzle !== 'string') return { error: 'Puzzle JSON needs a puzzle string.' }
      const puzzle = stringToBoard(body.puzzle, geometryOf(type).size)
      if (!puzzle) return { error: 'Puzzle string does not match the declared grid.' }
      let solution: number[] | null = null
      if (body.solution !== undefined) {
        if (typeof body.solution !== 'string') return { error: 'Solution must be a string.' }
        solution = stringToBoard(body.solution, geometryOf(type).size)
        if (!solution || solution.some((value) => value === 0)) return { error: 'Solution is incomplete or the wrong size.' }
      }
      return { type, puzzle, solution }
    } catch {
      return { error: 'Puzzle JSON could not be parsed.' }
    }
  }

  let type: GameType | null = null
  let puzzleText = ''
  let solutionText = ''
  const lines = trimmed.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const unlabeled: string[] = []
  for (const line of lines) {
    const match = /^(type|puzzle|solution)\s*:\s*(.+)$/i.exec(line)
    if (!match) {
      unlabeled.push(line.replace(/\s+/g, ''))
      continue
    }
    const key = match[1]!.toLowerCase()
    const value = match[2]!.trim()
    if (key === 'type') {
      if (value !== 'Default6x6' && value !== 'Default9x9' && value !== 'Default12x12') return { error: 'Unsupported puzzle type.' }
      type = value
    } else if (key === 'puzzle') puzzleText = value
    else solutionText = value
  }
  if (!type) {
    const blob = unlabeled.join('')
    if (blob.length === 36) type = 'Default6x6'
    else if (blob.length === 81) type = 'Default9x9'
    else if (blob.length === 144) type = 'Default12x12'
    else return { error: 'Could not tell whether this is a 6×6, 9×9, or 12×12 puzzle.' }
    puzzleText = blob
  } else if (!puzzleText) {
    puzzleText = unlabeled.join('')
  }
  const puzzle = stringToBoard(puzzleText, geometryOf(type).size)
  if (!puzzle) return { error: 'Puzzle digits do not match the grid size.' }
  let solution: number[] | null = null
  if (solutionText) {
    solution = stringToBoard(solutionText, geometryOf(type).size)
    if (!solution || solution.some((value) => value === 0)) return { error: 'Solution is incomplete or the wrong size.' }
  }
  return { type, puzzle, solution }
}

export interface NoteMark {
  row: number
  col: number
  value: number
}

export function notesToString(notes: readonly number[], size: number): string {
  let text = ''
  for (let index = 0; index < notes.length; index += 1) {
    const mask = notes[index] ?? 0
    const row = Math.floor(index / size)
    const col = index % size
    for (let digit = 1; digit <= size; digit += 1) {
      if ((mask & (1 << digit)) !== 0) {
        text += `${digitToChar(row)},${digitToChar(col)},${digitToChar(digit)};`
      }
    }
  }
  return text
}

export function notesFromString(text: string, size: number): number[] | null {
  const notes = Array.from({ length: size * size }, () => 0)
  if (!text) return notes
  const parts = text.split(';').filter(Boolean)
  for (const part of parts) {
    const bits = part.split(',')
    if (bits.length !== 3) return null
    const row = charToDigit(bits[0] ?? '')
    const col = charToDigit(bits[1] ?? '')
    const value = charToDigit(bits[2] ?? '')
    if (row === null || col === null || value === null) return null
    if (row >= size || col >= size || value < 1 || value > size) return null
    notes[row * size + col] = (notes[row * size + col] ?? 0) | (1 << value)
  }
  return notes
}
