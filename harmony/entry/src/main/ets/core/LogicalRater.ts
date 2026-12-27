import { GameDifficulty, RatingMetadata, TechniqueCountEntry } from './Types'

export const RATING_VERSION: string = 'libresudoku-logic-v3.0.0'
export const SCORE_POLICY_VERSION: string = 'libresudoku-effort-v1'
export const SIX_BY_SIX_LABEL_VERSION: string = 'libresudoku-6x6-labels-v1'

export interface RatingResult {
  difficulty: GameDifficulty
  metadata: RatingMetadata
}

function popcount(mask: number): number {
  let x = mask
  let count = 0
  while (x !== 0) {
    x &= x - 1
    count++
  }
  return count
}

function lowestDigit(mask: number): number {
  for (let d = 1; d <= 16; d++) {
    if ((mask & (1 << d)) !== 0) return d
  }
  return 0
}

function digitsInMask(mask: number, size: number): number[] {
  const out: number[] = []
  for (let d = 1; d <= size; d++) {
    if ((mask & (1 << d)) !== 0) out.push(d)
  }
  return out
}

/**
 * Exact Android RatingPolicy.weight(Technique) mapping using Android's persisted Technique enum names
 * so Android RatingMetadataSerializer deserializes HarmonyOS cloud snapshots & backups seamlessly.
 */
function techniqueWeight(name: string): number {
  switch (name) {
    case 'FULL_HOUSE':
    case 'SINGLE':
      return 4
    case 'HIDDEN_SINGLE_ROW':
    case 'HIDDEN_SINGLE_COLUMN':
    case 'HIDDEN_SINGLE_SECTION':
      return 14
    case 'POINTING_PAIR_TRIPLE_ROW':
    case 'POINTING_PAIR_TRIPLE_COLUMN':
    case 'ROW_BOX':
    case 'COLUMN_BOX':
      return 50
    case 'NAKED_PAIR_ROW':
    case 'NAKED_PAIR_COLUMN':
    case 'NAKED_PAIR_SECTION':
      return 60
    case 'HIDDEN_PAIR_ROW':
    case 'HIDDEN_PAIR_COLUMN':
    case 'HIDDEN_PAIR_SECTION':
      return 70
    case 'NAKED_TRIPLE':
      return 80
    case 'HIDDEN_TRIPLE':
      return 100
    case 'NAKED_QUAD':
      return 120
    case 'SKYSCRAPER':
    case 'FINNED_X_WING':
      return 130
    case 'X_WING':
      return 140
    case 'HIDDEN_QUAD':
    case 'SWORDFISH':
    case 'W_WING':
    case 'TWO_STRING_KITE':
    case 'COLOR_WRAP':
    case 'COLOR_TRAP':
      return 150
    case 'JELLYFISH':
    case 'XY_WING':
      return 160
    case 'XYZ_WING':
      return 180
    case 'X_CHAIN':
    case 'XY_CHAIN':
      return 260
    case 'AIC':
      return 280
    case 'ALS_XZ':
      return 300
    default:
      return 140
  }
}

export function scorePolicyIdentifier(size: number, boxH: number, boxW: number): string {
  const usesThresholds = size === 9 && boxH === 3 && boxW === 3
  const base = SCORE_POLICY_VERSION + (usesThresholds ? ':9x9' : ':technique-only')
  if (size === 6 && boxH === 2 && boxW === 3) {
    return `${base}:${SIX_BY_SIX_LABEL_VERSION}`
  }
  return base
}

/**
 * Logical Sudoku rater using Android-compatible Technique & LogicTier identifiers.
 * Covers: Full House, Naked Single, Hidden Single (Row/Col/Box), Pointing & Claiming
 * (Row/Col/Box), Naked/Hidden Pairs (Row/Col/Box), Naked/Hidden Triples,
 * X-Wing (Row & Col), Skyscraper, Swordfish, XY-Wing, XYZ-Wing.
 */
export function rateLogicalPuzzle(
  puzzle: number[],
  size: number,
  boxH: number,
  boxW: number
): RatingResult {
  const total = size * size
  const grid = puzzle.slice()
  const cands: number[] = new Array<number>(total).fill(0)
  const fullMask = ((1 << (size + 1)) - 2)
  const boxesPerRow = Math.floor(size / boxW)

  const rowUnits: number[][] = []
  const colUnits: number[][] = []
  const boxUnits: number[][] = []
  const allUnits: number[][] = []
  const unitKinds: Array<'row' | 'col' | 'box'> = []
  const peers: number[][] = []

  for (let r = 0; r < size; r++) {
    const unit: number[] = []
    for (let c = 0; c < size; c++) unit.push(r * size + c)
    rowUnits.push(unit)
    allUnits.push(unit)
    unitKinds.push('row')
  }
  for (let c = 0; c < size; c++) {
    const unit: number[] = []
    for (let r = 0; r < size; r++) unit.push(r * size + c)
    colUnits.push(unit)
    allUnits.push(unit)
    unitKinds.push('col')
  }
  for (let br = 0; br < size; br += boxH) {
    for (let bc = 0; bc < size; bc += boxW) {
      const unit: number[] = []
      for (let dr = 0; dr < boxH; dr++) {
        for (let dc = 0; dc < boxW; dc++) {
          unit.push((br + dr) * size + (bc + dc))
        }
      }
      boxUnits.push(unit)
      allUnits.push(unit)
      unitKinds.push('box')
    }
  }
  for (let idx = 0; idx < total; idx++) {
    const r = Math.floor(idx / size)
    const c = idx % size
    const b = Math.floor(r / boxH) * boxesPerRow + Math.floor(c / boxW)
    const set = new Set<number>()
    for (let i = 0; i < size; i++) {
      set.add(rowUnits[r][i])
      set.add(colUnits[c][i])
      set.add(boxUnits[b][i])
    }
    set.delete(idx)
    peers.push(Array.from(set))
  }

  let remaining = 0
  for (let i = 0; i < total; i++) {
    if (grid[i] === 0) {
      cands[i] = fullMask
      remaining++
    } else {
      cands[i] = 0
    }
  }
  for (let i = 0; i < total; i++) {
    const d = grid[i]
    if (d !== 0) {
      const bit = ~(1 << d)
      const pList = peers[i]
      for (let k = 0; k < pList.length; k++) {
        cands[pList[k]] &= bit
      }
    }
  }

  const counts = new Map<string, number>()
  let maxTier = 0 // 0=NAKED_SINGLES, 1=SINGLES, 2=BASIC, 3=ADVANCED, 4=CHAINS
  let effortScore = 0

  const recordTech = (name: string, tier: number): void => {
    counts.set(name, (counts.get(name) ?? 0) + 1)
    if (tier > maxTier) maxTier = tier
    effortScore += techniqueWeight(name)
  }

  const place = (idx: number, digit: number): void => {
    grid[idx] = digit
    cands[idx] = 0
    remaining--
    const bit = ~(1 << digit)
    const pList = peers[idx]
    for (let k = 0; k < pList.length; k++) {
      cands[pList[k]] &= bit
    }
  }

  let steps = 0
  const maxSteps = total * 12
  while (remaining > 0 && steps < maxSteps) {
    steps++
    let progressed = false

    // 1. Full House
    for (let u = 0; u < allUnits.length && !progressed; u++) {
      const unit = allUnits[u]
      let emptyIdx = -1
      let emptyCount = 0
      for (let i = 0; i < unit.length; i++) {
        if (grid[unit[i]] === 0) {
          emptyIdx = unit[i]
          emptyCount++
          if (emptyCount > 1) break
        }
      }
      if (emptyCount === 1 && emptyIdx >= 0 && popcount(cands[emptyIdx]) === 1) {
        place(emptyIdx, lowestDigit(cands[emptyIdx]))
        recordTech('FULL_HOUSE', 0)
        progressed = true
      }
    }
    if (progressed) continue

    // 2. Naked Single (Android Technique.SINGLE)
    for (let i = 0; i < total; i++) {
      if (grid[i] === 0 && popcount(cands[i]) === 1) {
        place(i, lowestDigit(cands[i]))
        recordTech('SINGLE', 0)
        progressed = true
        break
      }
    }
    if (progressed) continue

    // 3. Hidden Single (Row / Column / Section)
    for (let u = 0; u < allUnits.length && !progressed; u++) {
      const unit = allUnits[u]
      const kind = unitKinds[u]
      for (let d = 1; d <= size; d++) {
        const bit = 1 << d
        let target = -1
        let found = 0
        for (let i = 0; i < unit.length; i++) {
          const idx = unit[i]
          if (grid[idx] === 0 && (cands[idx] & bit) !== 0) {
            target = idx
            found++
            if (found > 1) break
          }
        }
        if (found === 1 && target >= 0) {
          place(target, d)
          const techName =
            kind === 'row'
              ? 'HIDDEN_SINGLE_ROW'
              : (kind === 'col' ? 'HIDDEN_SINGLE_COLUMN' : 'HIDDEN_SINGLE_SECTION')
          recordTech(techName, 1)
          progressed = true
          break
        }
      }
    }
    if (progressed) continue

    // 4a. Locked Candidates: Pointing (Box -> Row / Col)
    for (let b = 0; b < boxUnits.length && !progressed; b++) {
      const box = boxUnits[b]
      for (let d = 1; d <= size && !progressed; d++) {
        const bit = 1 << d
        let rowMask = 0
        let colMask = 0
        let onlyRow = -1
        let onlyCol = -1
        let hits = 0
        for (let i = 0; i < box.length; i++) {
          const idx = box[i]
          if (grid[idx] === 0 && (cands[idx] & bit) !== 0) {
            const r = Math.floor(idx / size)
            const c = idx % size
            rowMask |= (1 << r)
            colMask |= (1 << c)
            onlyRow = r
            onlyCol = c
            hits++
          }
        }
        if (hits >= 2 && popcount(rowMask) === 1 && onlyRow >= 0) {
          let elim = false
          const rUnit = rowUnits[onlyRow]
          for (let i = 0; i < rUnit.length; i++) {
            const idx = rUnit[i]
            const c = idx % size
            const cellBox = Math.floor(onlyRow / boxH) * boxesPerRow + Math.floor(c / boxW)
            if (cellBox !== b && (cands[idx] & bit) !== 0) {
              cands[idx] &= ~bit
              elim = true
            }
          }
          if (elim) {
            recordTech('POINTING_PAIR_TRIPLE_ROW', 2)
            progressed = true
          }
        }
        if (!progressed && hits >= 2 && popcount(colMask) === 1 && onlyCol >= 0) {
          let elim = false
          const cUnit = colUnits[onlyCol]
          for (let i = 0; i < cUnit.length; i++) {
            const idx = cUnit[i]
            const r = Math.floor(idx / size)
            const cellBox = Math.floor(r / boxH) * boxesPerRow + Math.floor(onlyCol / boxW)
            if (cellBox !== b && (cands[idx] & bit) !== 0) {
              cands[idx] &= ~bit
              elim = true
            }
          }
          if (elim) {
            recordTech('POINTING_PAIR_TRIPLE_COLUMN', 2)
            progressed = true
          }
        }
      }
    }
    if (progressed) continue

    // 4b. Locked Candidates: Claiming (Row/Col -> Box)
    for (let r = 0; r < size && !progressed; r++) {
      for (let d = 1; d <= size && !progressed; d++) {
        const bit = 1 << d
        let boxMask = 0
        let onlyBox = -1
        let hits = 0
        for (let c = 0; c < size; c++) {
          const idx = r * size + c
          if (grid[idx] === 0 && (cands[idx] & bit) !== 0) {
            const b = Math.floor(r / boxH) * boxesPerRow + Math.floor(c / boxW)
            boxMask |= (1 << b)
            onlyBox = b
            hits++
          }
        }
        if (hits >= 2 && popcount(boxMask) === 1 && onlyBox >= 0) {
          let elim = false
          const box = boxUnits[onlyBox]
          for (let i = 0; i < box.length; i++) {
            const idx = box[i]
            if (Math.floor(idx / size) !== r && (cands[idx] & bit) !== 0) {
              cands[idx] &= ~bit
              elim = true
            }
          }
          if (elim) {
            recordTech('ROW_BOX', 2)
            progressed = true
          }
        }
      }
    }
    for (let c = 0; c < size && !progressed; c++) {
      for (let d = 1; d <= size && !progressed; d++) {
        const bit = 1 << d
        let boxMask = 0
        let onlyBox = -1
        let hits = 0
        for (let r = 0; r < size; r++) {
          const idx = r * size + c
          if (grid[idx] === 0 && (cands[idx] & bit) !== 0) {
            const b = Math.floor(r / boxH) * boxesPerRow + Math.floor(c / boxW)
            boxMask |= (1 << b)
            onlyBox = b
            hits++
          }
        }
        if (hits >= 2 && popcount(boxMask) === 1 && onlyBox >= 0) {
          let elim = false
          const box = boxUnits[onlyBox]
          for (let i = 0; i < box.length; i++) {
            const idx = box[i]
            if (idx % size !== c && (cands[idx] & bit) !== 0) {
              cands[idx] &= ~bit
              elim = true
            }
          }
          if (elim) {
            recordTech('COLUMN_BOX', 2)
            progressed = true
          }
        }
      }
    }
    if (progressed) continue

    // 5. Naked Pairs (Row / Col / Section)
    for (let u = 0; u < allUnits.length && !progressed; u++) {
      const unit = allUnits[u]
      const kind = unitKinds[u]
      const pairCells: number[] = []
      for (let i = 0; i < unit.length; i++) {
        if (grid[unit[i]] === 0 && popcount(cands[unit[i]]) === 2) pairCells.push(unit[i])
      }
      for (let i = 0; i < pairCells.length && !progressed; i++) {
        for (let j = i + 1; j < pairCells.length && !progressed; j++) {
          const m = cands[pairCells[i]]
          if (m === cands[pairCells[j]]) {
            let elim = false
            for (let k = 0; k < unit.length; k++) {
              const idx = unit[k]
              if (idx !== pairCells[i] && idx !== pairCells[j] && (cands[idx] & m) !== 0) {
                cands[idx] &= ~m
                elim = true
              }
            }
            if (elim) {
              const techName =
                kind === 'row'
                  ? 'NAKED_PAIR_ROW'
                  : (kind === 'col' ? 'NAKED_PAIR_COLUMN' : 'NAKED_PAIR_SECTION')
              recordTech(techName, 2)
              progressed = true
            }
          }
        }
      }
    }
    if (progressed) continue

    // 6. Hidden Pairs (Row / Col / Section)
    for (let u = 0; u < allUnits.length && !progressed; u++) {
      const unit = allUnits[u]
      const kind = unitKinds[u]
      const digitCells: number[][] = []
      for (let d = 0; d <= size; d++) digitCells.push([])
      for (let i = 0; i < unit.length; i++) {
        const idx = unit[i]
        if (grid[idx] !== 0) continue
        const ds = digitsInMask(cands[idx], size)
        for (let k = 0; k < ds.length; k++) digitCells[ds[k]].push(idx)
      }
      for (let d1 = 1; d1 <= size && !progressed; d1++) {
        if (digitCells[d1].length !== 2) continue
        for (let d2 = d1 + 1; d2 <= size && !progressed; d2++) {
          if (digitCells[d2].length !== 2) continue
          if (digitCells[d1][0] === digitCells[d2][0] && digitCells[d1][1] === digitCells[d2][1]) {
            const pairMask = (1 << d1) | (1 << d2)
            const cA = digitCells[d1][0]
            const cB = digitCells[d1][1]
            if ((cands[cA] & ~pairMask) !== 0 || (cands[cB] & ~pairMask) !== 0) {
              cands[cA] &= pairMask
              cands[cB] &= pairMask
              const techName =
                kind === 'row'
                  ? 'HIDDEN_PAIR_ROW'
                  : (kind === 'col' ? 'HIDDEN_PAIR_COLUMN' : 'HIDDEN_PAIR_SECTION')
              recordTech(techName, 2)
              progressed = true
            }
          }
        }
      }
    }
    if (progressed) continue

    // 7. Naked Triples
    for (let u = 0; u < allUnits.length && !progressed; u++) {
      const unit = allUnits[u]
      const triCands: number[] = []
      for (let i = 0; i < unit.length; i++) {
        const pc = popcount(cands[unit[i]])
        if (grid[unit[i]] === 0 && pc >= 2 && pc <= 3) triCands.push(unit[i])
      }
      for (let i = 0; i < triCands.length && !progressed; i++) {
        for (let j = i + 1; j < triCands.length && !progressed; j++) {
          for (let k = j + 1; k < triCands.length && !progressed; k++) {
            const union = cands[triCands[i]] | cands[triCands[j]] | cands[triCands[k]]
            if (popcount(union) !== 3) continue
            let elim = false
            for (let m = 0; m < unit.length; m++) {
              const idx = unit[m]
              if (idx !== triCands[i] && idx !== triCands[j] && idx !== triCands[k] && (cands[idx] & union) !== 0) {
                cands[idx] &= ~union
                elim = true
              }
            }
            if (elim) {
              recordTech('NAKED_TRIPLE', 2)
              progressed = true
            }
          }
        }
      }
    }
    if (progressed) continue

    // 8. X-Wing (Rows -> Cols AND Cols -> Rows)
    for (let d = 1; d <= size && !progressed; d++) {
      const bit = 1 << d
      // Row-based X-Wing
      const rowCols: number[][] = []
      const eligibleRows: number[] = []
      for (let r = 0; r < size; r++) {
        const cols: number[] = []
        for (let c = 0; c < size; c++) {
          if (grid[r * size + c] === 0 && (cands[r * size + c] & bit) !== 0) cols.push(c)
        }
        rowCols.push(cols)
        if (cols.length === 2) eligibleRows.push(r)
      }
      for (let i = 0; i < eligibleRows.length && !progressed; i++) {
        for (let j = i + 1; j < eligibleRows.length && !progressed; j++) {
          const r1 = eligibleRows[i]
          const r2 = eligibleRows[j]
          if (rowCols[r1][0] === rowCols[r2][0] && rowCols[r1][1] === rowCols[r2][1]) {
            const c1 = rowCols[r1][0]
            const c2 = rowCols[r1][1]
            let elim = false
            for (let r = 0; r < size; r++) {
              if (r === r1 || r === r2) continue
              if ((cands[r * size + c1] & bit) !== 0) {
                cands[r * size + c1] &= ~bit
                elim = true
              }
              if ((cands[r * size + c2] & bit) !== 0) {
                cands[r * size + c2] &= ~bit
                elim = true
              }
            }
            if (elim) {
              recordTech('X_WING', 3)
              progressed = true
            }
          }
        }
      }
      // Column-based X-Wing
      if (!progressed) {
        const colRows: number[][] = []
        const eligibleCols: number[] = []
        for (let c = 0; c < size; c++) {
          const rows: number[] = []
          for (let r = 0; r < size; r++) {
            if (grid[r * size + c] === 0 && (cands[r * size + c] & bit) !== 0) rows.push(r)
          }
          colRows.push(rows)
          if (rows.length === 2) eligibleCols.push(c)
        }
        for (let i = 0; i < eligibleCols.length && !progressed; i++) {
          for (let j = i + 1; j < eligibleCols.length && !progressed; j++) {
            const c1 = eligibleCols[i]
            const c2 = eligibleCols[j]
            if (colRows[c1][0] === colRows[c2][0] && colRows[c1][1] === colRows[c2][1]) {
              const r1 = colRows[c1][0]
              const r2 = colRows[c1][1]
              let elim = false
              for (let c = 0; c < size; c++) {
                if (c === c1 || c === c2) continue
                if ((cands[r1 * size + c] & bit) !== 0) {
                  cands[r1 * size + c] &= ~bit
                  elim = true
                }
                if ((cands[r2 * size + c] & bit) !== 0) {
                  cands[r2 * size + c] &= ~bit
                  elim = true
                }
              }
              if (elim) {
                recordTech('X_WING', 3)
                progressed = true
              }
            }
          }
        }
      }
    }
    if (progressed) continue

    // 9. Skyscraper (rows sharing one column, eliminating from mutual peers of roof cells)
    for (let d = 1; d <= size && !progressed; d++) {
      const bit = 1 << d
      const rowPairs: Array<[number, number, number]> = []
      for (let r = 0; r < size; r++) {
        const cols: number[] = []
        for (let c = 0; c < size; c++) {
          if (grid[r * size + c] === 0 && (cands[r * size + c] & bit) !== 0) cols.push(c)
        }
        if (cols.length === 2) rowPairs.push([r, cols[0], cols[1]])
      }
      for (let i = 0; i < rowPairs.length && !progressed; i++) {
        for (let j = i + 1; j < rowPairs.length && !progressed; j++) {
          const a = rowPairs[i]
          const b = rowPairs[j]
          let roofA = -1
          let roofB = -1
          if (a[1] === b[1] && a[2] !== b[2]) {
            roofA = a[0] * size + a[2]
            roofB = b[0] * size + b[2]
          } else if (a[2] === b[2] && a[1] !== b[1]) {
            roofA = a[0] * size + a[1]
            roofB = b[0] * size + b[1]
          }
          if (roofA >= 0 && roofB >= 0) {
            const pA = new Set<number>(peers[roofA])
            let elim = false
            const pB = peers[roofB]
            for (let k = 0; k < pB.length; k++) {
              const target = pB[k]
              if (pA.has(target) && grid[target] === 0 && (cands[target] & bit) !== 0) {
                cands[target] &= ~bit
                elim = true
              }
            }
            if (elim) {
              recordTech('SKYSCRAPER', 3)
              progressed = true
            }
          }
        }
      }
    }
    if (progressed) continue

    // 10. XY-Wing
    const bivalues: number[] = []
    for (let i = 0; i < total; i++) {
      if (grid[i] === 0 && popcount(cands[i]) === 2) bivalues.push(i)
    }
    for (let p = 0; p < bivalues.length && !progressed; p++) {
      const pivot = bivalues[p]
      const pivotPeers = new Set<number>(peers[pivot])
      const pv = digitsInMask(cands[pivot], size)
      const x = pv[0]
      const y = pv[1]
      const xWings: number[] = []
      const yWings: number[] = []
      for (let q = 0; q < bivalues.length; q++) {
        const w = bivalues[q]
        if (w === pivot || !pivotPeers.has(w)) continue
        const m = cands[w]
        const hasX = (m & (1 << x)) !== 0
        const hasY = (m & (1 << y)) !== 0
        if (hasX && !hasY) xWings.push(w)
        if (hasY && !hasX) yWings.push(w)
      }
      for (let i = 0; i < xWings.length && !progressed; i++) {
        const wx = xWings[i]
        const z = lowestDigit(cands[wx] & ~(1 << x))
        const zBit = 1 << z
        const wxPeers = new Set<number>(peers[wx])
        for (let j = 0; j < yWings.length && !progressed; j++) {
          const wy = yWings[j]
          if ((cands[wy] & zBit) === 0) continue
          let elim = false
          const wyPeers = peers[wy]
          for (let k = 0; k < wyPeers.length; k++) {
            const target = wyPeers[k]
            if (target !== pivot && wxPeers.has(target) && (cands[target] & zBit) !== 0) {
              cands[target] &= ~zBit
              elim = true
            }
          }
          if (elim) {
            recordTech('XY_WING', 3)
            progressed = true
          }
        }
      }
    }
    if (!progressed) break
  }

  const logicallySolved = remaining === 0
  let tierName = 'SINGLES'
  let difficulty = GameDifficulty.Easy

  if (!logicallySolved) {
    tierName = 'CHAINS'
    difficulty = GameDifficulty.Challenge
  } else if (maxTier >= 3) {
    tierName = 'ADVANCED'
    difficulty = GameDifficulty.Hard
  } else if (maxTier === 2) {
    tierName = 'BASIC'
    difficulty = GameDifficulty.Moderate
  } else if (maxTier === 1) {
    tierName = 'SINGLES'
    difficulty = (size === 6 && boxH === 2 && boxW === 3) ? GameDifficulty.Moderate : GameDifficulty.Easy
  } else {
    tierName = 'NAKED_SINGLES'
    difficulty = GameDifficulty.Easy
  }

  // Score-based promotion for 9x9 matching Android RatingPolicy
  if (size === 9 && boxH === 3 && boxW === 3 && logicallySolved) {
    if (effortScore > 1600) {
      difficulty = GameDifficulty.Challenge
    } else if (effortScore > 1000 && difficulty !== GameDifficulty.Challenge) {
      difficulty = GameDifficulty.Hard
    } else if (effortScore > 800 && difficulty === GameDifficulty.Easy) {
      difficulty = GameDifficulty.Moderate
    }
  }

  const techEntries: TechniqueCountEntry[] = []
  counts.forEach((cnt: number, name: string) => {
    techEntries.push({ name, count: cnt })
  })
  techEntries.sort((a: TechniqueCountEntry, b: TechniqueCountEntry): number => a.name.localeCompare(b.name))

  return {
    difficulty,
    metadata: {
      version: RATING_VERSION,
      tier: tierName,
      techniqueCounts: techEntries,
      logicallySolved,
      effortScore,
      scorePolicy: scorePolicyIdentifier(size, boxH, boxW)
    }
  }
}
