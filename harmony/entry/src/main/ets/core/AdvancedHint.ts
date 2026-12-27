import {
  AdvancedHintData,
  AdvancedHintKind,
  AdvancedHintSettings,
  Cell,
  CellCoord,
  GameType,
  Note,
  getBoardSpec
} from './Types'

function getPeersOf(row: number, col: number, size: number, boxH: number, boxW: number): CellCoord[] {
  const out: CellCoord[] = []
  const seen = new Set<number>()
  for (let c = 0; c < size; c++) {
    if (c !== col) {
      seen.add(row * size + c)
      out.push({ row, col: c })
    }
  }
  for (let r = 0; r < size; r++) {
    if (r !== row) {
      const key = r * size + col
      if (!seen.has(key)) {
        seen.add(key)
        out.push({ row: r, col })
      }
    }
  }
  const br = Math.floor(row / boxH) * boxH
  const bc = Math.floor(col / boxW) * boxW
  for (let dr = 0; dr < boxH; dr++) {
    for (let dc = 0; dc < boxW; dc++) {
      const rr = br + dr
      const cc = bc + dc
      if (rr === row && cc === col) continue
      const key = rr * size + cc
      if (!seen.has(key)) {
        seen.add(key)
        out.push({ row: rr, col: cc })
      }
    }
  }
  return out
}

export function computeAllCandidates(grid: Cell[][], type: GameType): Note[] {
  const spec = getBoardSpec(type)
  const size = spec.size
  const notes: Note[] = []
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (grid[r][c].value !== 0) continue
      const used = new Set<number>()
      const peers = getPeersOf(r, c, size, spec.sectionHeight, spec.sectionWidth)
      for (let i = 0; i < peers.length; i++) {
        const v = grid[peers[i].row][peers[i].col].value
        if (v !== 0) used.add(v)
      }
      for (let d = 1; d <= size; d++) {
        if (!used.has(d)) {
          notes.push({ row: r, col: c, value: d })
        }
      }
    }
  }
  return notes
}

/**
 * Advanced Hint engine matching Android's exact 4-stage priority:
 * 1. Check Wrong Value
 * 2. Full House (box -> row -> col)
 * 3. Naked Single
 * 4. Hidden Single (box -> row -> col)
 */
export function findAdvancedHint(
  grid: Cell[][],
  solvedGrid: number[],
  notes: Note[],
  type: GameType,
  settings: AdvancedHintSettings
): AdvancedHintData | null {
  const spec = getBoardSpec(type)
  const size = spec.size

  // 1. Wrong Value
  if (settings.checkWrongValue && solvedGrid.length === size * size) {
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const cell = grid[r][c]
        const sol = solvedGrid[r * size + c]
        if (!cell.locked && cell.value !== 0 && sol !== 0 && cell.value !== sol) {
          return {
            kind: AdvancedHintKind.WrongValue,
            targetCell: { row: r, col: c },
            targetValue: cell.value,
            helpCells: [{ row: r, col: c }],
            unitKind: 'cell',
            unitIndex: r * size + c
          }
        }
      }
    }
  }

  // Pencil marks are often partial. Naked/Hidden singles must use the full
  // peer-eliminated candidate set, otherwise a stray note recommends a wrong digit.
  const noteCount = notes.length
  const workingNotes = computeAllCandidates(grid, type)
  const solvedKnown = solvedGrid.length === size * size
  const agrees = (r: number, c: number, digit: number): boolean => {
    if (!solvedKnown) return true
    const sol = solvedGrid[r * size + c]
    return noteCount >= 0 && (sol === 0 || sol === digit)
  }
  const cellCands: number[][][] = []
  for (let r = 0; r < size; r++) {
    const rowArr: number[][] = []
    for (let c = 0; c < size; c++) rowArr.push([])
    cellCands.push(rowArr)
  }
  for (let i = 0; i < workingNotes.length; i++) {
    const n = workingNotes[i]
    if (n.row >= 0 && n.row < size && n.col >= 0 && n.col < size && grid[n.row][n.col].value === 0) {
      if (!cellCands[n.row][n.col].includes(n.value)) {
        cellCands[n.row][n.col].push(n.value)
      }
    }
  }

  // 2. Full House (box -> row -> col)
  if (settings.fullHouse) {
    // Boxes
    let boxIdx = 0
    for (let br = 0; br < size; br += spec.sectionHeight) {
      for (let bc = 0; bc < size; bc += spec.sectionWidth) {
        const empties: CellCoord[] = []
        const unitCells: CellCoord[] = []
        const present = new Set<number>()
        for (let dr = 0; dr < spec.sectionHeight; dr++) {
          for (let dc = 0; dc < spec.sectionWidth; dc++) {
            const rr = br + dr
            const cc = bc + dc
            unitCells.push({ row: rr, col: cc })
            const v = grid[rr][cc].value
            if (v === 0) empties.push({ row: rr, col: cc })
            else present.add(v)
          }
        }
        if (empties.length === 1) {
          for (let d = 1; d <= size; d++) {
            if (!present.has(d) && agrees(empties[0].row, empties[0].col, d)) {
              return {
                kind: AdvancedHintKind.FullHouse,
                targetCell: empties[0],
                targetValue: d,
                helpCells: unitCells,
                unitKind: 'box',
                unitIndex: boxIdx
              }
            }
          }
        }
        boxIdx++
      }
    }
    // Rows
    for (let r = 0; r < size; r++) {
      const empties: CellCoord[] = []
      const unitCells: CellCoord[] = []
      const present = new Set<number>()
      for (let c = 0; c < size; c++) {
        unitCells.push({ row: r, col: c })
        const v = grid[r][c].value
        if (v === 0) empties.push({ row: r, col: c })
        else present.add(v)
      }
      if (empties.length === 1) {
        for (let d = 1; d <= size; d++) {
          if (!present.has(d) && agrees(empties[0].row, empties[0].col, d)) {
            return {
              kind: AdvancedHintKind.FullHouse,
              targetCell: empties[0],
              targetValue: d,
              helpCells: unitCells,
              unitKind: 'row',
              unitIndex: r
            }
          }
        }
      }
    }
    // Columns
    for (let c = 0; c < size; c++) {
      const empties: CellCoord[] = []
      const unitCells: CellCoord[] = []
      const present = new Set<number>()
      for (let r = 0; r < size; r++) {
        unitCells.push({ row: r, col: c })
        const v = grid[r][c].value
        if (v === 0) empties.push({ row: r, col: c })
        else present.add(v)
      }
      if (empties.length === 1) {
        for (let d = 1; d <= size; d++) {
          if (!present.has(d) && agrees(empties[0].row, empties[0].col, d)) {
            return {
              kind: AdvancedHintKind.FullHouse,
              targetCell: empties[0],
              targetValue: d,
              helpCells: unitCells,
              unitKind: 'col',
              unitIndex: c
            }
          }
        }
      }
    }
  }

  // 3. Naked Single
  if (settings.nakedSingle) {
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (grid[r][c].value === 0 && cellCands[r][c].length === 1 && agrees(r, c, cellCands[r][c][0])) {
          const val = cellCands[r][c][0]
          const peers = getPeersOf(r, c, size, spec.sectionHeight, spec.sectionWidth)
          const filledPeers = peers.filter((p: CellCoord): boolean => grid[p.row][p.col].value !== 0)
          return {
            kind: AdvancedHintKind.NakedSingle,
            targetCell: { row: r, col: c },
            targetValue: val,
            helpCells: filledPeers,
            unitKind: 'cell',
            unitIndex: r * size + c
          }
        }
      }
    }
  }

  // 4. Hidden Single (box -> row -> col)
  if (settings.hiddenSingle) {
    // Boxes
    let boxIdx = 0
    for (let br = 0; br < size; br += spec.sectionHeight) {
      for (let bc = 0; bc < size; bc += spec.sectionWidth) {
        const unitCells: CellCoord[] = []
        for (let dr = 0; dr < spec.sectionHeight; dr++) {
          for (let dc = 0; dc < spec.sectionWidth; dc++) {
            unitCells.push({ row: br + dr, col: bc + dc })
          }
        }
        for (let d = 1; d <= size; d++) {
          const spots = unitCells.filter((p: CellCoord): boolean =>
            grid[p.row][p.col].value === 0 && cellCands[p.row][p.col].includes(d)
          )
          if (spots.length === 1 && agrees(spots[0].row, spots[0].col, d)) {
            return {
              kind: AdvancedHintKind.HiddenSingle,
              targetCell: spots[0],
              targetValue: d,
              helpCells: unitCells,
              unitKind: 'box',
              unitIndex: boxIdx
            }
          }
        }
        boxIdx++
      }
    }
    // Rows
    for (let r = 0; r < size; r++) {
      const unitCells: CellCoord[] = []
      for (let c = 0; c < size; c++) unitCells.push({ row: r, col: c })
      for (let d = 1; d <= size; d++) {
        const spots = unitCells.filter((p: CellCoord): boolean =>
          grid[p.row][p.col].value === 0 && cellCands[p.row][p.col].includes(d)
        )
        if (spots.length === 1 && agrees(spots[0].row, spots[0].col, d)) {
          return {
            kind: AdvancedHintKind.HiddenSingle,
            targetCell: spots[0],
            targetValue: d,
            helpCells: unitCells,
            unitKind: 'row',
            unitIndex: r
          }
        }
      }
    }
    // Columns
    for (let c = 0; c < size; c++) {
      const unitCells: CellCoord[] = []
      for (let r = 0; r < size; r++) unitCells.push({ row: r, col: c })
      for (let d = 1; d <= size; d++) {
        const spots = unitCells.filter((p: CellCoord): boolean =>
          grid[p.row][p.col].value === 0 && cellCands[p.row][p.col].includes(d)
        )
        if (spots.length === 1 && agrees(spots[0].row, spots[0].col, d)) {
          return {
            kind: AdvancedHintKind.HiddenSingle,
            targetCell: spots[0],
            targetValue: d,
            helpCells: unitCells,
            unitKind: 'col',
            unitIndex: c
          }
        }
      }
    }
  }

  return null
}
