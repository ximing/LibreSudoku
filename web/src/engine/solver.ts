import { boxId, type Geometry } from './types.ts'

export interface SolveOptions {
  /** Stop after this many solutions. Two means "more than one". */
  limit?: number
  /** Bail out and report an unknown count when the search exceeds this many nodes. */
  maxNodes?: number
  /** Receives the first solution when one is found. */
  capture?: number[]
}

export type SolutionCount = { solutions: number; exhausted: boolean }

function bitCount(value: number): number {
  let count = 0
  let bits = value
  while (bits) {
    bits &= bits - 1
    count += 1
  }
  return count
}

function boxAt(geometry: Geometry, row: number, col: number): number {
  return boxId(geometry, row, col)
}

/** Counts solutions. `exhausted` is false when the node budget stopped the search. */
export function countSolutions(givens: readonly number[], geometry: Geometry, options: SolveOptions = {}): SolutionCount {
  const limit = options.limit ?? 2
  const maxNodes = options.maxNodes ?? Number.POSITIVE_INFINITY
  const { size } = geometry
  const cellCount = size * size
  if (givens.length !== cellCount) return { solutions: 0, exhausted: true }

  const rowMask = Array.from({ length: size }, () => 0)
  const colMask = Array.from({ length: size }, () => 0)
  const boxMask = Array.from({ length: size }, () => 0)
  const placed = givens.slice()
  const empties: number[] = []
  const all = (1 << (size + 1)) - 2

  for (let index = 0; index < cellCount; index += 1) {
    const value = givens[index] ?? 0
    const row = Math.floor(index / size)
    const col = index % size
    if (value === 0) {
      empties.push(index)
      continue
    }
    if (value < 1 || value > size) return { solutions: 0, exhausted: true }
    const bit = 1 << value
    const box = boxAt(geometry, row, col)
    if ((rowMask[row]! & bit) || (colMask[col]! & bit) || (boxMask[box]! & bit)) return { solutions: 0, exhausted: true }
    rowMask[row] = rowMask[row]! | bit
    colMask[col] = colMask[col]! | bit
    boxMask[box] = boxMask[box]! | bit
  }

  let solutions = 0
  let nodes = 0
  let exhausted = true

  const search = (depth: number): void => {
    if (solutions >= limit) return
    if (depth === empties.length) {
      if (solutions === 0 && options.capture) options.capture.splice(0, options.capture.length, ...placed)
      solutions += 1
      return
    }
    nodes += 1
    if (nodes > maxNodes) {
      exhausted = false
      solutions = limit
      return
    }

    let best = depth
    let bestCand = 0
    let bestCount = size + 1
    for (let cursor = depth; cursor < empties.length; cursor += 1) {
      const index = empties[cursor]!
      const row = Math.floor(index / size)
      const col = index % size
      const cand = all & ~(rowMask[row]! | colMask[col]! | boxMask[boxAt(geometry, row, col)]!)
      const count = bitCount(cand)
      if (count < bestCount) {
        best = cursor
        bestCand = cand
        bestCount = count
        if (count === 0) break
      }
    }
    if (bestCount === 0) return

    const swap = empties[depth]!
    empties[depth] = empties[best]!
    empties[best] = swap
    const index = empties[depth]!
    const row = Math.floor(index / size)
    const col = index % size
    const box = boxAt(geometry, row, col)
    let cand = bestCand
    while (cand !== 0 && solutions < limit && exhausted) {
      const bit = cand & -cand
      cand ^= bit
      placed[index] = Math.log2(bit)
      rowMask[row] = rowMask[row]! | bit
      colMask[col] = colMask[col]! | bit
      boxMask[box] = boxMask[box]! | bit
      search(depth + 1)
      placed[index] = 0
      rowMask[row] = rowMask[row]! ^ bit
      colMask[col] = colMask[col]! ^ bit
      boxMask[box] = boxMask[box]! ^ bit
    }
    empties[best] = empties[depth]!
    empties[depth] = swap
  }

  search(0)
  if (!exhausted) return { solutions: limit, exhausted: false }
  return { solutions, exhausted: true }
}

export function isValidComplete(values: readonly number[], geometry: Geometry): boolean {
  return countSolutions(values, geometry, { limit: 1 }).solutions === 1 && values.every((value) => value !== 0)
}

/** Fills a complete grid. `randomIndex` chooses among the candidates of the most constrained cell. */
export function fillGrid(geometry: Geometry, randomIndex: (count: number) => number): number[] | null {
  const { size } = geometry
  const values = Array.from({ length: size * size }, () => 0)
  const rowMask = Array.from({ length: size }, () => 0)
  const colMask = Array.from({ length: size }, () => 0)
  const boxMask = Array.from({ length: size }, () => 0)
  const all = (1 << (size + 1)) - 2

  const search = (): boolean => {
    let best = -1
    let bestCand = 0
    let bestCount = size + 1
    for (let cursor = 0; cursor < values.length; cursor += 1) {
      if (values[cursor] !== 0) continue
      const row = Math.floor(cursor / size)
      const col = cursor % size
      const cand = all & ~(rowMask[row]! | colMask[col]! | boxMask[boxAt(geometry, row, col)]!)
      const count = bitCount(cand)
      if (count < bestCount) {
        best = cursor
        bestCand = cand
        bestCount = count
        if (count === 0) break
      }
    }
    if (best === -1) return true
    if (bestCount === 0) return false
    const row = Math.floor(best / size)
    const col = best % size
    const box = boxAt(geometry, row, col)
    const candidates: number[] = []
    let cand = bestCand
    while (cand !== 0) {
      const bit = cand & -cand
      cand ^= bit
      candidates.push(Math.log2(bit))
    }
    while (candidates.length > 0) {
      const choice = candidates.splice(randomIndex(candidates.length), 1)[0]!
      const bit = 1 << choice
      values[best] = choice
      rowMask[row] = rowMask[row]! | bit
      colMask[col] = colMask[col]! | bit
      boxMask[box] = boxMask[box]! | bit
      if (search()) return true
      rowMask[row] = rowMask[row]! ^ bit
      colMask[col] = colMask[col]! ^ bit
      boxMask[box] = boxMask[box]! ^ bit
      values[best] = 0
    }
    return false
  }

  return search() ? values : null
}

export function solveUnique(givens: readonly number[], geometry: Geometry, maxNodes = 200_000): number[] | null {
  const capture: number[] = []
  const count = countSolutions(givens, geometry, { limit: 2, maxNodes, capture })
  if (!count.exhausted || count.solutions !== 1 || capture.length !== givens.length) return null
  return capture
}

export function hasConflict(values: readonly number[], geometry: Geometry, index: number): boolean {
  const value = values[index] ?? 0
  if (value === 0) return false
  const { size, boxHeight, boxWidth } = geometry
  const row = Math.floor(index / size)
  const col = index % size
  for (let cursor = 0; cursor < size; cursor += 1) {
    const rowIndex = row * size + cursor
    const colIndex = cursor * size + col
    if (rowIndex !== index && values[rowIndex] === value) return true
    if (colIndex !== index && values[colIndex] === value) return true
  }
  const originRow = Math.floor(row / boxHeight) * boxHeight
  const originCol = Math.floor(col / boxWidth) * boxWidth
  for (let rowCursor = originRow; rowCursor < originRow + boxHeight; rowCursor += 1) {
    for (let colCursor = originCol; colCursor < originCol + boxWidth; colCursor += 1) {
      const peer = rowCursor * size + colCursor
      if (peer !== index && values[peer] === value) return true
    }
  }
  return false
}

export function conflictMask(values: readonly number[], geometry: Geometry): boolean[] {
  return values.map((_, index) => hasConflict(values, geometry, index))
}
