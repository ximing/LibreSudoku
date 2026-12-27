import { SeededRandom } from './Random'

/**
 * Knuth's Algorithm X Dancing Links (DLX) Exact-Cover Sudoku Engine.
 * Supports 6x6 (2x3), 9x9 (3x3), and 12x12 (3x4) rectangular-box Sudoku grids.
 * Uses flat Int32Arrays for zero GC churn and instant uniqueness checks.
 */
export interface DlxSolveResult {
  solutions: number[][]
  nodesVisited: number
  budgetExceeded: boolean
}

export class DlxEngine {
  readonly size: number
  readonly boxH: number
  readonly boxW: number
  private readonly numCols: number

  private left: Int32Array
  private right: Int32Array
  private up: Int32Array
  private down: Int32Array
  private colOf: Int32Array
  private rowIdOf: Int32Array
  private colSize: Int32Array
  private nodeCount: number

  // Maps rowId -> (row * size + col) * size + (digit - 1)
  private rowCell: Int32Array
  private rowDigit: Int32Array
  private cellDigitToRowId: Int32Array
  private rowFirstNode: Int32Array

  private nodesVisited: number = 0
  private maxNodes: number = 2000000
  private budgetExceeded: boolean = false

  constructor(size: number, boxH: number, boxW: number, rng?: SeededRandom) {
    this.size = size
    this.boxH = boxH
    this.boxW = boxW
    const cells = size * size
    this.numCols = 4 * cells
    const totalRows = cells * size
    const maxNodesAlloc = this.numCols + 1 + totalRows * 4 + 4

    this.left = new Int32Array(maxNodesAlloc)
    this.right = new Int32Array(maxNodesAlloc)
    this.up = new Int32Array(maxNodesAlloc)
    this.down = new Int32Array(maxNodesAlloc)
    this.colOf = new Int32Array(maxNodesAlloc)
    this.rowIdOf = new Int32Array(maxNodesAlloc)
    this.colSize = new Int32Array(this.numCols + 1)

    this.rowCell = new Int32Array(totalRows)
    this.rowDigit = new Int32Array(totalRows)
    this.cellDigitToRowId = new Int32Array(totalRows)
    this.rowFirstNode = new Int32Array(totalRows)

    // Initialize header 0 and column headers 1..numCols
    for (let c = 0; c <= this.numCols; c++) {
      this.left[c] = c === 0 ? this.numCols : c - 1
      this.right[c] = c === this.numCols ? 0 : c + 1
      this.up[c] = c
      this.down[c] = c
      this.colOf[c] = c
      this.colSize[c] = 0
    }
    this.nodeCount = this.numCols + 1

    // Build candidate ordering (optionally shuffled for randomized full-board generation)
    const order: number[] = []
    for (let i = 0; i < totalRows; i++) {
      order.push(i)
    }
    if (rng) {
      rng.shuffle(order)
    }

    const boxesPerRow = Math.floor(size / boxW)
    for (let rowId = 0; rowId < totalRows; rowId++) {
      const code = order[rowId]
      const cellIdx = Math.floor(code / size)
      const digitIdx = code % size // 0..size-1
      const r = Math.floor(cellIdx / size)
      const c = cellIdx % size
      const box = Math.floor(r / boxH) * boxesPerRow + Math.floor(c / boxW)

      this.rowCell[rowId] = cellIdx
      this.rowDigit[rowId] = digitIdx + 1
      this.cellDigitToRowId[code] = rowId

      const c1 = 1 + cellIdx
      const c2 = 1 + cells + r * size + digitIdx
      const c3 = 1 + 2 * cells + c * size + digitIdx
      const c4 = 1 + 3 * cells + box * size + digitIdx
      this.rowFirstNode[rowId] = this.appendRow(rowId, c1, c2, c3, c4)
    }
  }

  private appendRow(rowId: number, c1: number, c2: number, c3: number, c4: number): number {
    const cols: number[] = [c1, c2, c3, c4]
    const first = this.nodeCount
    for (let i = 0; i < 4; i++) {
      const col = cols[i]
      const n = this.nodeCount++
      this.colOf[n] = col
      this.rowIdOf[n] = rowId

      // Vertical link above header `col`
      const u = this.up[col]
      this.up[n] = u
      this.down[n] = col
      this.down[u] = n
      this.up[col] = n
      this.colSize[col]++

      // Horizontal link
      this.left[n] = i === 0 ? first + 3 : n - 1
      this.right[n] = i === 3 ? first : n + 1
    }
    return first
  }

  private cover(col: number): void {
    this.right[this.left[col]] = this.right[col]
    this.left[this.right[col]] = this.left[col]
    for (let i = this.down[col]; i !== col; i = this.down[i]) {
      for (let j = this.right[i]; j !== i; j = this.right[j]) {
        this.up[this.down[j]] = this.up[j]
        this.down[this.up[j]] = this.down[j]
        this.colSize[this.colOf[j]]--
      }
    }
  }

  private uncover(col: number): void {
    for (let i = this.up[col]; i !== col; i = this.up[i]) {
      for (let j = this.left[i]; j !== i; j = this.left[j]) {
        this.colSize[this.colOf[j]]++
        this.up[this.down[j]] = j
        this.down[this.up[j]] = j
      }
    }
    this.right[this.left[col]] = col
    this.left[this.right[col]] = col
  }

  private chooseColumn(): number {
    let bestCol = 0
    let bestSize = 0x7fffffff
    for (let c = this.right[0]; c !== 0; c = this.right[c]) {
      const sz = this.colSize[c]
      if (sz < bestSize) {
        bestSize = sz
        bestCol = c
        if (sz <= 1) break
      }
    }
    return bestCol
  }

  private search(
    solutionStack: number[],
    maxSolutions: number,
    results: number[][],
    excludedRowId: number
  ): void {
    if (results.length >= maxSolutions || this.budgetExceeded) return
    if (this.nodesVisited >= this.maxNodes) {
      this.budgetExceeded = true
      return
    }
    this.nodesVisited++

    if (this.right[0] === 0) {
      const grid: number[] = new Array<number>(this.size * this.size).fill(0)
      for (let i = 0; i < solutionStack.length; i++) {
        const rid = solutionStack[i]
        grid[this.rowCell[rid]] = this.rowDigit[rid]
      }
      results.push(grid)
      return
    }

    const col = this.chooseColumn()
    if (this.colSize[col] === 0) return

    this.cover(col)
    for (let r = this.down[col]; r !== col; r = this.down[r]) {
      const rid = this.rowIdOf[r]
      if (rid === excludedRowId) continue
      solutionStack.push(rid)
      for (let j = this.right[r]; j !== r; j = this.right[j]) {
        this.cover(this.colOf[j])
      }
      this.search(solutionStack, maxSolutions, results, excludedRowId)
      solutionStack.pop()
      for (let j = this.left[r]; j !== r; j = this.left[j]) {
        this.uncover(this.colOf[j])
      }
      if (results.length >= maxSolutions || this.budgetExceeded) break
    }
    this.uncover(col)
  }

  /**
   * Solves a board (0 for empty, 1..size for given) up to `maxSolutions`.
   */
  solve(
    board: number[],
    maxSolutions: number = 2,
    maxNodes: number = 2000000,
    excludedCell: number = -1,
    excludedDigit: number = 0
  ): DlxSolveResult {
    this.nodesVisited = 0
    this.maxNodes = maxNodes
    this.budgetExceeded = false

    const coveredCols: number[] = []
    const presetRows: number[] = []
    let valid = true

    const coveredSet = new Set<number>()
    const cells = this.size * this.size
    for (let idx = 0; idx < cells; idx++) {
      const d = board[idx]
      if (d <= 0 || d > this.size) continue
      const rowId = this.cellDigitToRowId[idx * this.size + (d - 1)]
      const first = this.rowFirstNode[rowId]
      // Verify none of its 4 constraints are already covered (conflict check)
      const cols: number[] = []
      let curr = first
      for (let k = 0; k < 4; k++) {
        const col = this.colOf[curr]
        if (coveredSet.has(col)) {
          valid = false
          break
        }
        cols.push(col)
        curr = this.right[curr]
      }
      if (!valid) break
      presetRows.push(rowId)
      for (let k = 0; k < 4; k++) {
        coveredSet.add(cols[k])
        this.cover(cols[k])
        coveredCols.push(cols[k])
      }
    }

    const results: number[][] = []
    if (valid) {
      let excludedRowId = -1
      if (excludedCell >= 0 && excludedDigit >= 1 && excludedDigit <= this.size) {
        excludedRowId = this.cellDigitToRowId[excludedCell * this.size + (excludedDigit - 1)]
      }
      this.search(presetRows.slice(), maxSolutions, results, excludedRowId)
    }

    // Uncover in reverse order so the DLX matrix is 100% restored for reuse
    for (let i = coveredCols.length - 1; i >= 0; i--) {
      this.uncover(coveredCols[i])
    }

    return {
      solutions: results,
      nodesVisited: this.nodesVisited,
      budgetExceeded: this.budgetExceeded
    }
  }

  /**
   * Fast check: given a puzzle with `removedCell` cleared to 0 and its known `originalDigit`,
   * does an alternative solution exist (i.e. removing this clue breaks uniqueness)?
   */
  hasAlternativeAfterRemoval(
    puzzleWithZeroAtCell: number[],
    removedCell: number,
    originalDigit: number,
    maxNodes: number = 150000
  ): boolean {
    const res = this.solve(puzzleWithZeroAtCell, 1, maxNodes, removedCell, originalDigit)
    return res.budgetExceeded || res.solutions.length > 0
  }
}
