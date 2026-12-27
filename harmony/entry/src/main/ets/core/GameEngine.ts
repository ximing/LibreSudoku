import { computeAllCandidates, findAdvancedHint } from './AdvancedHint'
import { decodeBoardToGrid, decodeBoardValues, decodeCages, decodeNotes, encodeGridToString, encodeNotes } from './Codec'
import {
  AdvancedHintData,
  AdvancedHintKind,
  AppSettings,
  Cage,
  Cell,
  CellCoord,
  GameDifficulty,
  GameType,
  HINT_PENALTY_SEC,
  InputMethod,
  MISTAKE_LIMIT_COUNT,
  MistakesMethod,
  Note,
  RecordEntry,
  SavedGame,
  SudokuBoard,
  getBoardSpec,
  isKillerType
} from './Types'

export interface HistorySnapshot {
  boardValues: number[]
  notes: Note[]
}

export type GameEffectKind = 'none' | 'place' | 'draft' | 'erase' | 'mistake' | 'unit_complete' | 'victory'

export interface GameMoveResult {
  state: ActiveGameState
  effect: GameEffectKind
  placedCell: CellCoord | null
  mistakeCell: CellCoord | null
  completedUnitCells: CellCoord[]
  completedUnitOrigin: CellCoord | null
  justWon: boolean
  justLost: boolean
}

export interface ActiveGameState {
  boardUid: number
  type: GameType
  difficulty: GameDifficulty
  size: number
  sectionHeight: number
  sectionWidth: number
  initialBoard: string
  solvedValues: number[]
  cages: Cage[]
  grid: Cell[][]
  notes: Note[]
  showNotes: boolean
  selectedCell: CellCoord | null
  digitFirstNumber: number
  overrideDigitFirst: boolean
  notesMode: boolean
  eraseMode: boolean
  paused: boolean
  timerSec: number
  mistakes: number
  hintsUsed: number
  notesTaken: number
  completed: boolean
  giveUp: boolean
  won: boolean
  canContinue: boolean
  showSolution: boolean
  startedAt: number
  lastPlayed: number
  finishedAt: number | null
  history: HistorySnapshot[]
  historyIndex: number
  activeAdvancedHint: AdvancedHintData | null
}

function cloneGrid(grid: Cell[][]): Cell[][] {
  const out: Cell[][] = []
  for (let r = 0; r < grid.length; r++) {
    const row: Cell[] = []
    for (let c = 0; c < grid[r].length; c++) {
      const cell = grid[r][c]
      row.push({
        row: cell.row,
        col: cell.col,
        value: cell.value,
        error: cell.error,
        locked: cell.locked
      })
    }
    out.push(row)
  }
  return out
}

function cloneNotes(notes: Note[]): Note[] {
  const out: Note[] = []
  for (let i = 0; i < notes.length; i++) {
    out.push({ row: notes[i].row, col: notes[i].col, value: notes[i].value })
  }
  return out
}

function gridToValues(grid: Cell[][]): number[] {
  const out: number[] = []
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      out.push(grid[r][c].value)
    }
  }
  return out
}

function sameSnapshot(a: HistorySnapshot, b: HistorySnapshot): boolean {
  if (a.boardValues.length !== b.boardValues.length || a.notes.length !== b.notes.length) return false
  for (let i = 0; i < a.boardValues.length; i++) {
    if (a.boardValues[i] !== b.boardValues[i]) return false
  }
  for (let i = 0; i < a.notes.length; i++) {
    if (
      a.notes[i].row !== b.notes[i].row ||
      a.notes[i].col !== b.notes[i].col ||
      a.notes[i].value !== b.notes[i].value
    ) {
      return false
    }
  }
  return true
}

export function isCellRuleValid(
  grid: Cell[][],
  row: number,
  col: number,
  size: number,
  boxH: number,
  boxW: number,
  cages: Cage[]
): boolean {
  const val = grid[row][col].value
  if (val === 0) return true
  for (let c = 0; c < size; c++) {
    if (c !== col && grid[row][c].value === val) return false
  }
  for (let r = 0; r < size; r++) {
    if (r !== row && grid[r][col].value === val) return false
  }
  const br = Math.floor(row / boxH) * boxH
  const bc = Math.floor(col / boxW) * boxW
  for (let dr = 0; dr < boxH; dr++) {
    for (let dc = 0; dc < boxW; dc++) {
      const rr = br + dr
      const cc = bc + dc
      if ((rr !== row || cc !== col) && grid[rr][cc].value === val) return false
    }
  }
  if (cages.length > 0) {
    for (let i = 0; i < cages.length; i++) {
      const cage = cages[i]
      let inCage = false
      for (let j = 0; j < cage.cells.length; j++) {
        if (cage.cells[j].row === row && cage.cells[j].col === col) {
          inCage = true
          break
        }
      }
      if (!inCage) continue
      let sum = 0
      let filled = 0
      for (let j = 0; j < cage.cells.length; j++) {
        const cc = cage.cells[j]
        const cv = grid[cc.row][cc.col].value
        if ((cc.row !== row || cc.col !== col) && cv === val) return false
        if (cv > 0) {
          sum += cv
          filled++
        }
      }
      if (sum > cage.sum) return false
      if (filled === cage.cells.length && sum !== cage.sum) return false
      break
    }
  }
  return true
}

export function recomputeErrors(
  grid: Cell[][],
  solvedValues: number[],
  size: number,
  boxH: number,
  boxW: number,
  cages: Cage[],
  method: MistakesMethod
): void {
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const cell = grid[r][c]
      if (cell.locked || cell.value === 0 || method === MistakesMethod.Off) {
        cell.error = false
      } else if (method === MistakesMethod.CompareSolution) {
        const sol = solvedValues[r * size + c]
        cell.error = sol !== 0 && cell.value !== sol
      } else {
        cell.error = !isCellRuleValid(grid, r, c, size, boxH, boxW, cages)
      }
    }
  }
}

export function isBoardSolved(
  grid: Cell[][],
  solvedValues: number[],
  size: number,
  boxH: number,
  boxW: number,
  cages: Cage[]
): boolean {
  let hasSolution = solvedValues.length === size * size
  if (hasSolution) {
    for (let i = 0; i < solvedValues.length; i++) {
      if (solvedValues[i] === 0) {
        hasSolution = false
        break
      }
    }
  }
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const v = grid[r][c].value
      if (v === 0) return false
      if (hasSolution) {
        if (v !== solvedValues[r * size + c]) return false
      } else {
        if (!isCellRuleValid(grid, r, c, size, boxH, boxW, cages)) return false
      }
    }
  }
  return true
}

function completedUnitKeys(
  grid: Cell[][],
  solvedValues: number[],
  size: number,
  boxH: number,
  boxW: number,
  cages: Cage[]
): Set<string> {
  const keys = new Set<string>()
  const cellOk = (r: number, c: number): boolean => {
    const v = grid[r][c].value
    if (v === 0) return false
    if (solvedValues.length === size * size && solvedValues[r * size + c] !== 0) {
      return v === solvedValues[r * size + c]
    }
    return isCellRuleValid(grid, r, c, size, boxH, boxW, cages)
  }
  // Rows
  for (let r = 0; r < size; r++) {
    let ok = true
    for (let c = 0; c < size; c++) {
      if (!cellOk(r, c)) {
        ok = false
        break
      }
    }
    if (ok) keys.add(`r:${r}`)
  }
  // Cols
  for (let c = 0; c < size; c++) {
    let ok = true
    for (let r = 0; r < size; r++) {
      if (!cellOk(r, c)) {
        ok = false
        break
      }
    }
    if (ok) keys.add(`c:${c}`)
  }
  // Boxes
  let bIdx = 0
  for (let br = 0; br < size; br += boxH) {
    for (let bc = 0; bc < size; bc += boxW) {
      let ok = true
      for (let dr = 0; dr < boxH && ok; dr++) {
        for (let dc = 0; dc < boxW; dc++) {
          if (!cellOk(br + dr, bc + dc)) {
            ok = false
            break
          }
        }
      }
      if (ok) keys.add(`b:${bIdx}`)
      bIdx++
    }
  }
  return keys
}

function unitCellsFromKey(key: string, size: number, boxH: number, boxW: number): CellCoord[] {
  const out: CellCoord[] = []
  const parts = key.split(':')
  const kind = parts[0]
  const idx = parseInt(parts[1], 10)
  if (kind === 'r') {
    for (let c = 0; c < size; c++) out.push({ row: idx, col: c })
  } else if (kind === 'c') {
    for (let r = 0; r < size; r++) out.push({ row: r, col: idx })
  } else if (kind === 'b') {
    const boxesPerRow = Math.floor(size / boxW)
    const br = Math.floor(idx / boxesPerRow) * boxH
    const bc = (idx % boxesPerRow) * boxW
    for (let dr = 0; dr < boxH; dr++) {
      for (let dc = 0; dc < boxW; dc++) {
        out.push({ row: br + dr, col: bc + dc })
      }
    }
  }
  return out
}

export function createActiveGameState(
  board: SudokuBoard,
  saved: SavedGame | null,
  settings: AppSettings,
  nowSec?: number
): ActiveGameState {
  const now = nowSec ?? Math.floor(Date.now() / 1000)
  const spec = getBoardSpec(board.type)
  const cages = isKillerType(board.type) ? decodeCages(board.killerCages) : []
  const currentStr = saved ? saved.currentBoard : board.initialBoard
  const grid = decodeBoardToGrid(currentStr, board.initialBoard, spec.size)
  const solvedValues = decodeBoardValues(board.solvedBoard, spec.size)
  const notes = saved ? decodeNotes(saved.notes, spec.size) : []
  recomputeErrors(grid, solvedValues, spec.size, spec.sectionHeight, spec.sectionWidth, cages, settings.mistakesMethod)

  const snap: HistorySnapshot = {
    boardValues: gridToValues(grid),
    notes: cloneNotes(notes)
  }

  const completed = saved ? saved.completed : false
  const giveUp = saved ? saved.giveUp : false
  const won = completed && !giveUp && isBoardSolved(grid, solvedValues, spec.size, spec.sectionHeight, spec.sectionWidth, cages)
  const canContinue = saved ? saved.canContinue : true

  return {
    boardUid: board.uid,
    type: board.type,
    difficulty: board.difficulty,
    size: spec.size,
    sectionHeight: spec.sectionHeight,
    sectionWidth: spec.sectionWidth,
    initialBoard: board.initialBoard,
    solvedValues,
    cages,
    grid,
    notes,
    showNotes: true,
    selectedCell: null,
    digitFirstNumber: 0,
    overrideDigitFirst: false,
    notesMode: false,
    eraseMode: false,
    paused: false,
    timerSec: saved ? saved.timerSec : 0,
    mistakes: saved ? saved.mistakes : 0,
    hintsUsed: 0,
    notesTaken: notes.length,
    completed,
    giveUp,
    won,
    canContinue,
    showSolution: false,
    startedAt: saved?.startedAt ?? now,
    lastPlayed: now,
    finishedAt: saved?.finishedAt ?? null,
    history: [snap],
    historyIndex: 0,
    activeAdvancedHint: null
  }
}

export function cloneState(s: ActiveGameState): ActiveGameState {
  return {
    boardUid: s.boardUid,
    type: s.type,
    difficulty: s.difficulty,
    size: s.size,
    sectionHeight: s.sectionHeight,
    sectionWidth: s.sectionWidth,
    initialBoard: s.initialBoard,
    solvedValues: s.solvedValues.slice(),
    cages: s.cages,
    grid: cloneGrid(s.grid),
    notes: cloneNotes(s.notes),
    showNotes: s.showNotes,
    selectedCell: s.selectedCell ? { row: s.selectedCell.row, col: s.selectedCell.col } : null,
    digitFirstNumber: s.digitFirstNumber,
    overrideDigitFirst: s.overrideDigitFirst,
    notesMode: s.notesMode,
    eraseMode: s.eraseMode,
    paused: s.paused,
    timerSec: s.timerSec,
    mistakes: s.mistakes,
    hintsUsed: s.hintsUsed,
    notesTaken: s.notesTaken,
    completed: s.completed,
    giveUp: s.giveUp,
    won: s.won,
    canContinue: s.canContinue,
    showSolution: s.showSolution,
    startedAt: s.startedAt,
    lastPlayed: s.lastPlayed,
    finishedAt: s.finishedAt,
    history: s.history.slice(),
    historyIndex: s.historyIndex,
    activeAdvancedHint: s.activeAdvancedHint
  }
}

function pushHistory(state: ActiveGameState): void {
  const snap: HistorySnapshot = {
    boardValues: gridToValues(state.grid),
    notes: cloneNotes(state.notes)
  }
  const current = state.history[state.historyIndex]
  if (current && sameSnapshot(current, snap)) return
  const nextHist = state.history.slice(0, state.historyIndex + 1)
  nextHist.push(snap)
  if (nextHist.length > 200) {
    nextHist.shift()
  }
  state.history = nextHist
  state.historyIndex = nextHist.length - 1
}

function noOp(state: ActiveGameState): GameMoveResult {
  return {
    state,
    effect: 'none',
    placedCell: null,
    mistakeCell: null,
    completedUnitCells: [],
    completedUnitOrigin: null,
    justWon: false,
    justLost: false
  }
}

function removePeerNotes(
  notes: Note[],
  row: number,
  col: number,
  digit: number,
  boxH: number,
  boxW: number
): Note[] {
  const br = Math.floor(row / boxH) * boxH
  const bc = Math.floor(col / boxW) * boxW
  return notes.filter((n: Note): boolean => {
    if (n.value !== digit) return true
    if (n.row === row || n.col === col) return false
    const inBox = n.row >= br && n.row < br + boxH && n.col >= bc && n.col < bc + boxW
    return !inBox
  })
}

export function applyDigitToCell(
  prev: ActiveGameState,
  row: number,
  col: number,
  digit: number,
  asNote: boolean,
  settings: AppSettings,
  countMistake: boolean = true,
  nowSec?: number
): GameMoveResult {
  if (prev.paused || prev.won || prev.giveUp || (prev.completed && !prev.canContinue)) {
    return noOp(prev)
  }
  if (row < 0 || row >= prev.size || col < 0 || col >= prev.size) return noOp(prev)
  const next = cloneState(prev)
  next.lastPlayed = nowSec ?? Math.floor(Date.now() / 1000)
  next.activeAdvancedHint = null
  const cell = next.grid[row][col]
  if (cell.locked) return noOp(next)

  if (asNote) {
    if (cell.value !== 0) return noOp(next)
    const idx = next.notes.findIndex(
      (n: Note): boolean => n.row === row && n.col === col && n.value === digit
    )
    if (idx >= 0) {
      next.notes.splice(idx, 1)
    } else {
      next.notes.push({ row, col, value: digit })
      next.notesTaken++
    }
    next.showNotes = true
    pushHistory(next)
    return {
      state: next,
      effect: 'draft',
      placedCell: null,
      mistakeCell: null,
      completedUnitCells: [],
      completedUnitOrigin: null,
      justWon: false,
      justLost: false
    }
  }

  const prevCompletedUnits = completedUnitKeys(
    prev.grid,
    prev.solvedValues,
    prev.size,
    prev.sectionHeight,
    prev.sectionWidth,
    prev.cages
  )

  // Toggle off if pressing same digit in cell-first mode or overwrite
  const clearing = cell.value === digit
  cell.value = clearing ? 0 : digit

  // Remove cell's own notes when placing a value
  if (!clearing) {
    next.notes = next.notes.filter((n: Note): boolean => !(n.row === row && n.col === col))
    if (settings.autoEraseNotes) {
      next.notes = removePeerNotes(next.notes, row, col, digit, next.sectionHeight, next.sectionWidth)
    }
  }

  recomputeErrors(
    next.grid,
    next.solvedValues,
    next.size,
    next.sectionHeight,
    next.sectionWidth,
    next.cages,
    settings.mistakesMethod
  )
  pushHistory(next)

  if (!clearing) releaseExhaustedDigit(next, settings)

  if (clearing) {
    return {
      state: next,
      effect: 'erase',
      placedCell: null,
      mistakeCell: null,
      completedUnitCells: [],
      completedUnitOrigin: null,
      justWon: false,
      justLost: false
    }
  }

  // Check mistake
  let isMistake = false
  if (countMistake && settings.mistakesMethod !== MistakesMethod.Off) {
    isMistake = next.grid[row][col].error
  }
  if (isMistake) {
    next.mistakes++
    let justLost = false
    if (settings.mistakesLimit && next.mistakes >= MISTAKE_LIMIT_COUNT) {
      next.giveUp = true
      next.completed = true
      next.canContinue = false
      next.finishedAt = next.lastPlayed
      justLost = true
    }
    return {
      state: next,
      effect: 'mistake',
      placedCell: { row, col },
      mistakeCell: { row, col },
      completedUnitCells: [],
      completedUnitOrigin: null,
      justWon: false,
      justLost
    }
  }

  // Check newly completed units (row / col / box)
  const nextCompletedUnits = completedUnitKeys(
    next.grid,
    next.solvedValues,
    next.size,
    next.sectionHeight,
    next.sectionWidth,
    next.cages
  )
  const shimmerCells: CellCoord[] = []
  const shimmerSeen = new Set<number>()
  nextCompletedUnits.forEach((k: string) => {
    if (!prevCompletedUnits.has(k)) {
      const cells = unitCellsFromKey(k, next.size, next.sectionHeight, next.sectionWidth)
      for (let i = 0; i < cells.length; i++) {
        const key = cells[i].row * next.size + cells[i].col
        if (!shimmerSeen.has(key)) {
          shimmerSeen.add(key)
          shimmerCells.push(cells[i])
        }
      }
    }
  })

  // Check win
  if (isBoardSolved(next.grid, next.solvedValues, next.size, next.sectionHeight, next.sectionWidth, next.cages)) {
    next.won = true
    next.completed = true
    next.giveUp = false
    next.canContinue = false
    next.finishedAt = next.lastPlayed
    next.eraseMode = false
    next.notesMode = false
    return {
      state: next,
      effect: 'victory',
      placedCell: { row, col },
      mistakeCell: null,
      completedUnitCells: shimmerCells,
      completedUnitOrigin: shimmerCells.length > 0 ? { row, col } : null,
      justWon: true,
      justLost: false
    }
  }

  return {
    state: next,
    effect: shimmerCells.length > 0 ? 'unit_complete' : 'place',
    placedCell: { row, col },
    mistakeCell: null,
    completedUnitCells: shimmerCells,
    completedUnitOrigin: shimmerCells.length > 0 ? { row, col } : null,
    justWon: false,
    justLost: false
  }
}

export function eraseCellAt(
  prev: ActiveGameState,
  row: number,
  col: number,
  settings: AppSettings
): GameMoveResult {
  if (prev.paused || prev.won || prev.giveUp || (prev.completed && !prev.canContinue)) return noOp(prev)
  const next = cloneState(prev)
  next.activeAdvancedHint = null
  const cell = next.grid[row][col]
  if (cell.locked) return noOp(next)

  const hadValue = cell.value !== 0
  const prevNoteCount = next.notes.length
  cell.value = 0
  next.notes = next.notes.filter((n: Note): boolean => !(n.row === row && n.col === col))
  const changed = hadValue || next.notes.length !== prevNoteCount
  if (!changed) return noOp(next)

  recomputeErrors(
    next.grid,
    next.solvedValues,
    next.size,
    next.sectionHeight,
    next.sectionWidth,
    next.cages,
    settings.mistakesMethod
  )
  pushHistory(next)
  return {
    state: next,
    effect: 'erase',
    placedCell: null,
    mistakeCell: null,
    completedUnitCells: [],
    completedUnitOrigin: null,
    justWon: false,
    justLost: false
  }
}

export function tapBoardCell(
  prev: ActiveGameState,
  row: number,
  col: number,
  settings: AppSettings,
  isLongPress: boolean = false
): GameMoveResult {
  if (prev.paused || prev.won || prev.giveUp || (prev.completed && !prev.canContinue)) {
    return noOp(prev)
  }
  const next = cloneState(prev)
  next.selectedCell = { row, col }

  const usingDigitFirst = settings.inputMethod === InputMethod.DigitFirst || next.overrideDigitFirst

  if (next.eraseMode) {
    return eraseCellAt(next, row, col, settings)
  }

  if (usingDigitFirst && next.digitFirstNumber > 0) {
    const useNotes = isLongPress ? !next.notesMode : next.notesMode
    return applyDigitToCell(next, row, col, next.digitFirstNumber, useNotes, settings)
  }

  return noOp(next)
}

export function tapNumberKey(
  prev: ActiveGameState,
  digit: number,
  settings: AppSettings,
  isLongPress: boolean = false
): GameMoveResult {
  if (prev.paused || prev.won || prev.giveUp || (prev.completed && !prev.canContinue)) {
    return noOp(prev)
  }
  const next = cloneState(prev)
  next.eraseMode = false

  if (settings.inputMethod === InputMethod.CellFirst && !isLongPress) {
    next.overrideDigitFirst = false
    next.digitFirstNumber = 0
    if (next.selectedCell) {
      return applyDigitToCell(next, next.selectedCell.row, next.selectedCell.col, digit, next.notesMode, settings)
    }
    return noOp(next)
  }

  // Digit-first (or long-press override in cell-first mode)
  if (isLongPress && settings.inputMethod === InputMethod.CellFirst) {
    next.overrideDigitFirst = true
  }
  next.digitFirstNumber = next.digitFirstNumber === digit ? 0 : digit
  return noOp(next)
}

export function tapEraseToolbar(
  prev: ActiveGameState,
  settings: AppSettings,
  isLongPress: boolean = false
): GameMoveResult {
  if (prev.paused || prev.won || prev.giveUp || (prev.completed && !prev.canContinue)) return noOp(prev)
  const next = cloneState(prev)
  const usingDigitFirst = settings.inputMethod === InputMethod.DigitFirst || next.overrideDigitFirst
  if (isLongPress || usingDigitFirst) {
    next.eraseMode = !next.eraseMode
    if (next.eraseMode) {
      next.digitFirstNumber = 0
    }
    return noOp(next)
  }
  if (next.selectedCell) {
    return eraseCellAt(next, next.selectedCell.row, next.selectedCell.col, settings)
  }
  return noOp(next)
}

export function undoMove(prev: ActiveGameState, settings: AppSettings): GameMoveResult {
  if (prev.historyIndex <= 0 || prev.won || prev.giveUp) return noOp(prev)
  const next = cloneState(prev)
  next.historyIndex--
  const snap = next.history[next.historyIndex]
  for (let r = 0; r < next.size; r++) {
    for (let c = 0; c < next.size; c++) {
      if (!next.grid[r][c].locked) {
        next.grid[r][c].value = snap.boardValues[r * next.size + c]
      }
    }
  }
  next.notes = cloneNotes(snap.notes)
  next.activeAdvancedHint = null
  recomputeErrors(
    next.grid,
    next.solvedValues,
    next.size,
    next.sectionHeight,
    next.sectionWidth,
    next.cages,
    settings.mistakesMethod
  )
  return {
    state: next,
    effect: 'erase',
    placedCell: null,
    mistakeCell: null,
    completedUnitCells: [],
    completedUnitOrigin: null,
    justWon: false,
    justLost: false
  }
}

export function redoMove(prev: ActiveGameState, settings: AppSettings): GameMoveResult {
  if (prev.historyIndex >= prev.history.length - 1 || prev.won || prev.giveUp) return noOp(prev)
  const next = cloneState(prev)
  next.historyIndex++
  const snap = next.history[next.historyIndex]
  for (let r = 0; r < next.size; r++) {
    for (let c = 0; c < next.size; c++) {
      if (!next.grid[r][c].locked) {
        next.grid[r][c].value = snap.boardValues[r * next.size + c]
      }
    }
  }
  next.notes = cloneNotes(snap.notes)
  next.activeAdvancedHint = null
  recomputeErrors(
    next.grid,
    next.solvedValues,
    next.size,
    next.sectionHeight,
    next.sectionWidth,
    next.cages,
    settings.mistakesMethod
  )
  return {
    state: next,
    effect: 'place',
    placedCell: null,
    mistakeCell: null,
    completedUnitCells: [],
    completedUnitOrigin: null,
    justWon: false,
    justLost: false
  }
}

/**
 * Regular Hint: fills selected editable cell (or first empty editable cell if none selected),
 * adds +30s penalty, increments hintsUsed, does not count as mistake.
 */
export function useRegularHint(prev: ActiveGameState, settings: AppSettings): GameMoveResult {
  if (prev.paused || prev.won || prev.giveUp || (prev.completed && !prev.canContinue)) return noOp(prev)
  if (prev.solvedValues.length !== prev.size * prev.size) return noOp(prev)

  let target: CellCoord | null = prev.selectedCell
  if (target) {
    const selected = prev.grid[target.row][target.col]
    const selectedSol = prev.solvedValues[target.row * prev.size + target.col]
    // A correct or given cell must not be toggled off by the hint (+30s).
    if (selected.locked || selected.value === selectedSol) target = null
  }
  if (!target) {
    for (let r = 0; r < prev.size && !target; r++) {
      for (let c = 0; c < prev.size; c++) {
        const cell = prev.grid[r][c]
        if (!cell.locked && cell.value !== prev.solvedValues[r * prev.size + c]) {
          target = { row: r, col: c }
          break
        }
      }
    }
  }
  if (!target) return noOp(prev)
  const sol = prev.solvedValues[target.row * prev.size + target.col]
  if (sol <= 0 || prev.grid[target.row][target.col].value === sol) return noOp(prev)

  const pre = cloneState(prev)
  pre.selectedCell = target
  pre.hintsUsed++
  pre.timerSec += HINT_PENALTY_SEC
  return applyDigitToCell(pre, target.row, target.col, sol, false, settings, false)
}

export function requestAdvancedHint(prev: ActiveGameState, settings: AppSettings): ActiveGameState {
  if (prev.paused || prev.won || prev.giveUp || (prev.completed && !prev.canContinue)) return prev
  const next = cloneState(prev)
  const hint = findAdvancedHint(next.grid, next.solvedValues, next.notes, next.type, settings.advancedHint)
  next.activeAdvancedHint = hint
  if (hint) {
    next.selectedCell = { row: hint.targetCell.row, col: hint.targetCell.col }
  }
  return next
}

export function applyActiveAdvancedHint(prev: ActiveGameState, settings: AppSettings): GameMoveResult {
  const hint = prev.activeAdvancedHint
  if (!hint) return noOp(prev)
  const next = cloneState(prev)
  next.activeAdvancedHint = null
  if (hint.kind === AdvancedHintKind.WrongValue) {
    return eraseCellAt(next, hint.targetCell.row, hint.targetCell.col, settings)
  }
  const solIdx = hint.targetCell.row * next.size + hint.targetCell.col
  const sol = solIdx >= 0 && solIdx < next.solvedValues.length ? next.solvedValues[solIdx] : 0
  if (sol > 0 && hint.targetValue !== sol) return noOp(next)
  return applyDigitToCell(next, hint.targetCell.row, hint.targetCell.col, hint.targetValue, false, settings, false)
}

function releaseExhaustedDigit(state: ActiveGameState, settings: AppSettings): void {
  const digitFirst = settings.inputMethod === InputMethod.DigitFirst || state.overrideDigitFirst
  if (!digitFirst || state.digitFirstNumber <= 0) return
  const counts = remainingDigitCounts(state.grid, state.size)
  const digit = state.digitFirstNumber
  if (digit < counts.length && counts[digit] <= 0) state.digitFirstNumber = 0
}

export function computeNotesForState(prev: ActiveGameState): ActiveGameState {
  if (prev.paused || prev.won || prev.giveUp) return prev
  const next = cloneState(prev)
  next.notes = computeAllCandidates(next.grid, next.type)
  next.showNotes = true
  pushHistory(next)
  return next
}

export function clearNotesForState(prev: ActiveGameState): ActiveGameState {
  if (prev.paused || prev.won || prev.giveUp) return prev
  const next = cloneState(prev)
  next.notes = []
  pushHistory(next)
  return next
}

export function giveUpGame(prev: ActiveGameState, nowSec?: number): ActiveGameState {
  if (prev.won || prev.giveUp) return prev
  const next = cloneState(prev)
  next.giveUp = true
  next.completed = true
  next.canContinue = false
  next.paused = false
  next.finishedAt = nowSec ?? Math.floor(Date.now() / 1000)
  next.lastPlayed = next.finishedAt
  next.activeAdvancedHint = null
  return next
}

/**
 * Restart game: allowed during active play or after Give Up / Mistake Limit (disallowed after a win).
 * Matches Android commit ef86726.
 */
export function restartGame(prev: ActiveGameState, settings: AppSettings, nowSec?: number): ActiveGameState {
  if (prev.won) return prev
  const now = nowSec ?? Math.floor(Date.now() / 1000)
  const next = cloneState(prev)
  const initValues = decodeBoardValues(next.initialBoard, next.size)
  for (let r = 0; r < next.size; r++) {
    for (let c = 0; c < next.size; c++) {
      const initVal = initValues[r * next.size + c]
      next.grid[r][c] = {
        row: r,
        col: c,
        value: initVal,
        error: false,
        locked: initVal !== 0
      }
    }
  }
  next.notes = []
  next.mistakes = 0
  next.hintsUsed = 0
  next.notesTaken = 0
  next.completed = false
  next.giveUp = false
  next.won = false
  next.canContinue = true
  next.showSolution = false
  next.paused = false
  next.eraseMode = false
  next.notesMode = false
  next.activeAdvancedHint = null
  if (settings.resetTimerOnRestart) {
    next.timerSec = 0
  }
  next.lastPlayed = now
  next.finishedAt = null
  next.history = [{ boardValues: gridToValues(next.grid), notes: [] }]
  next.historyIndex = 0
  return next
}

export function remainingDigitCounts(grid: Cell[][], size: number): number[] {
  const counts: number[] = new Array<number>(size + 1).fill(size)
  counts[0] = 0
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const v = grid[r][c].value
      if (v >= 1 && v <= size) {
        counts[v]--
      }
    }
  }
  return counts
}

export function boardProgressRatio(grid: Cell[][]): number {
  let total = 0
  let filled = 0
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      total++
      if (grid[r][c].value !== 0) filled++
    }
  }
  return total === 0 ? 0 : filled / total
}

export function boardStringProgressRatio(boardStr: string): number {
  if (!boardStr || boardStr.length === 0) return 0
  let filled = 0
  for (let i = 0; i < boardStr.length; i++) {
    const ch = boardStr.charAt(i)
    if (ch !== '0' && ch !== '.' && ch !== '-' && ch !== '_') filled++
  }
  return filled / boardStr.length
}

export function toSavedGame(state: ActiveGameState): SavedGame {
  return {
    uid: state.boardUid,
    currentBoard: encodeGridToString(state.grid, '0', false),
    notes: encodeNotes(state.notes),
    timerSec: state.timerSec,
    completed: state.completed,
    giveUp: state.giveUp,
    mistakes: state.mistakes,
    canContinue: state.canContinue,
    lastPlayed: state.lastPlayed,
    startedAt: state.startedAt,
    finishedAt: state.finishedAt
  }
}

export interface ComputedStats {
  gamesStarted: number
  gamesCompleted: number
  winRatePercent: number
  currentStreak: number
  bestStreak: number
  bestTimeSec: number | null
  averageTimeSec: number | null
  topRecords: RecordEntry[]
}

export function computeStatistics(
  boards: SudokuBoard[],
  savedGames: SavedGame[],
  records: RecordEntry[],
  filterType: GameType,
  filterDifficulty: GameDifficulty
): ComputedStats {
  const boardMap = new Map<number, SudokuBoard>()
  for (let i = 0; i < boards.length; i++) {
    boardMap.set(boards[i].uid, boards[i])
  }

  const matchesFilter = (type: GameType, diff: GameDifficulty): boolean => {
    const typeOk = filterType === GameType.Unspecified || type === filterType
    const diffOk = filterDifficulty === GameDifficulty.Unspecified || diff === filterDifficulty
    return typeOk && diffOk
  }

  const filteredSaved: SavedGame[] = []
  for (let i = 0; i < savedGames.length; i++) {
    const sg = savedGames[i]
    const b = boardMap.get(sg.uid)
    if (b && matchesFilter(b.type, b.difficulty)) {
      filteredSaved.push(sg)
    }
  }

  // Sort by completion / play time ascending matching Android HomeViewModel & CloudSyncRepository
  const ordered = filteredSaved.slice().sort((a: SavedGame, b: SavedGame): number => {
    const ta = a.finishedAt ?? a.lastPlayed ?? a.startedAt ?? a.uid
    const tb = b.finishedAt ?? b.lastPlayed ?? b.startedAt ?? b.uid
    return ta !== tb ? ta - tb : a.uid - b.uid
  })

  let gamesStarted = ordered.length
  let gamesCompleted = 0
  let currentStreak = 0
  let bestStreak = 0

  for (let i = 0; i < ordered.length; i++) {
    const sg = ordered[i]
    if (sg.completed && !sg.giveUp && !sg.canContinue) {
      gamesCompleted++
      currentStreak++
      if (currentStreak > bestStreak) bestStreak = currentStreak
    } else if (sg.giveUp || (sg.completed && sg.canContinue)) {
      currentStreak = 0
    }
  }

  const filteredRecords = records
    .filter((r: RecordEntry): boolean => matchesFilter(r.type, r.difficulty))
    .sort((a: RecordEntry, b: RecordEntry): number => a.timeSec - b.timeSec)

  let bestTimeSec: number | null = null
  let averageTimeSec: number | null = null
  if (filteredRecords.length > 0) {
    bestTimeSec = filteredRecords[0].timeSec
    let sum = 0
    for (let i = 0; i < filteredRecords.length; i++) {
      sum += filteredRecords[i].timeSec
    }
    averageTimeSec = Math.round(sum / filteredRecords.length)
  }

  return {
    gamesStarted,
    gamesCompleted,
    winRatePercent: gamesStarted > 0 ? Math.round((gamesCompleted / gamesStarted) * 100) : 0,
    currentStreak,
    bestStreak,
    bestTimeSec,
    averageTimeSec,
    topRecords: filteredRecords.slice(0, 5)
  }
}

export function formatDurationSec(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec))
  const hours = Math.floor(safe / 3600)
  const mins = Math.floor((safe % 3600) / 60)
  const secs = safe % 60
  const mm = mins.toString().padStart(2, '0')
  const ss = secs.toString().padStart(2, '0')
  if (hours > 0) {
    return `${hours}:${mm}:${ss}`
  }
  return `${mm}:${ss}`
}
