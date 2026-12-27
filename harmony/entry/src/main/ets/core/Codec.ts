import { Cage, Cell, CellCoord, GameType, Note, getBoardSpec } from './Types'

export const EMPTY_SEPARATORS: string[] = ['0', '.', '-', '_']

const DIGITS_LOWER: string = '0123456789abc'

export function digitToChar(digit: number, upper: boolean = false): string {
  if (digit <= 0 || digit > 12) return '0'
  const ch = DIGITS_LOWER.charAt(digit)
  return upper ? ch.toUpperCase() : ch
}

export function charToDigit(ch: string, maxDigit: number = 12): number {
  if (ch.length === 0) return 0
  const c = ch.toLowerCase()
  if (c === '0' || c === '.' || c === '-' || c === '_') return 0
  const idx = DIGITS_LOWER.indexOf(c)
  if (idx >= 1 && idx <= maxDigit) return idx
  return 0
}

export function decodeBoardValues(boardStr: string, size: number): number[] {
  const total = size * size
  const values: number[] = []
  for (let i = 0; i < total; i++) {
    const ch = i < boardStr.length ? boardStr.charAt(i) : '0'
    values.push(charToDigit(ch, size))
  }
  return values
}

export function encodeBoardValues(values: number[], emptyChar: string = '0', upper: boolean = false): string {
  let out = ''
  for (let i = 0; i < values.length; i++) {
    const v = values[i]
    out += v <= 0 ? emptyChar : digitToChar(v, upper)
  }
  return out
}

export function decodeBoardToGrid(
  currentStr: string,
  initialStr: string,
  size: number
): Cell[][] {
  const cur = decodeBoardValues(currentStr, size)
  const init = decodeBoardValues(initialStr, size)
  const grid: Cell[][] = []
  for (let r = 0; r < size; r++) {
    const row: Cell[] = []
    for (let c = 0; c < size; c++) {
      const idx = r * size + c
      const initVal = init[idx]
      const val = cur[idx] !== 0 ? cur[idx] : initVal
      row.push({
        row: r,
        col: c,
        value: val,
        error: false,
        locked: initVal !== 0
      })
    }
    grid.push(row)
  }
  return grid
}

export function encodeGridToString(grid: Cell[][], emptyChar: string = '0', upper: boolean = false): string {
  let out = ''
  for (let r = 0; r < grid.length; r++) {
    const row = grid[r]
    for (let c = 0; c < row.length; c++) {
      const v = row[c].value
      out += v <= 0 ? emptyChar : digitToChar(v, upper)
    }
  }
  return out
}

export function decodeNotes(notesStr: string, size: number): Note[] {
  if (!notesStr || notesStr.trim().length === 0) return []
  const result: Note[] = []
  const seen = new Set<string>()
  const chunks = notesStr.split(';')
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i].trim()
    if (chunk.length === 0) continue
    const parts = chunk.split(',')
    if (parts.length !== 3) continue
    const r = parseInt(parts[0], 13)
    const c = parseInt(parts[1], 13)
    const v = parseInt(parts[2], 13)
    if (isNaN(r) || isNaN(c) || isNaN(v)) continue
    if (r < 0 || r >= size || c < 0 || c >= size || v < 1 || v > size) continue
    const key = `${r},${c},${v}`
    if (!seen.has(key)) {
      seen.add(key)
      result.push({ row: r, col: c, value: v })
    }
  }
  return result
}

export function encodeNotes(notes: Note[]): string {
  if (notes.length === 0) return ''
  const sorted: Note[] = notes.slice().sort((a: Note, b: Note): number => {
    if (a.row !== b.row) return a.row - b.row
    if (a.col !== b.col) return a.col - b.col
    return a.value - b.value
  })
  let out = ''
  for (let i = 0; i < sorted.length; i++) {
    const n = sorted[i]
    out += `${n.row.toString(13)},${n.col.toString(13)},${n.value.toString(13)};`
  }
  return out
}

interface RawCageCell {
  row?: number
  col?: number
}

interface RawCage {
  id?: number
  sum?: number
  cells?: RawCageCell[]
}

export function decodeCages(cagesJson: string | null): Cage[] {
  if (!cagesJson || cagesJson.trim().length === 0) return []
  try {
    const parsed = JSON.parse(cagesJson) as RawCage[]
    if (!Array.isArray(parsed)) return []
    const cages: Cage[] = []
    for (let i = 0; i < parsed.length; i++) {
      const item = parsed[i]
      if (!item || typeof item.sum !== 'number' || !Array.isArray(item.cells)) continue
      const cells: CellCoord[] = []
      for (let j = 0; j < item.cells.length; j++) {
        const cell = item.cells[j]
        if (cell && typeof cell.row === 'number' && typeof cell.col === 'number') {
          cells.push({ row: Math.floor(cell.row), col: Math.floor(cell.col) })
        }
      }
      if (cells.length > 0) {
        cages.push({
          id: typeof item.id === 'number' ? Math.floor(item.id) : i + 1,
          sum: Math.floor(item.sum),
          cells
        })
      }
    }
    return cages
  } catch {
    return []
  }
}

export function encodeCages(cages: Cage[]): string {
  return JSON.stringify(cages)
}

export interface ParsedPuzzleString {
  type: GameType
  board: string
}

/**
 * Parses a single puzzle string of 36 (6x6), 81 (9x9), or 144 (12x12) chars.
 * Accepts 0, ., -, _ for empty and 1-9, a-c / A-C for digits.
 */
export function parseSinglePuzzleString(raw: string, expectedType?: GameType): ParsedPuzzleString | null {
  const cleaned = raw.replace(/\s+/g, '')
  let type: GameType
  let size: number
  if (cleaned.length === 36) {
    type = GameType.Default6x6
    size = 6
  } else if (cleaned.length === 81) {
    type = GameType.Default9x9
    size = 9
  } else if (cleaned.length === 144) {
    type = GameType.Default12x12
    size = 12
  } else {
    return null
  }
  if (expectedType && getBoardSpec(expectedType).size !== size) {
    return null
  }
  const values: number[] = []
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned.charAt(i).toLowerCase()
    if (ch === '0' || ch === '.' || ch === '-' || ch === '_') {
      values.push(0)
    } else {
      const idx = DIGITS_LOWER.indexOf(ch)
      if (idx < 1 || idx > size) {
        return null
      }
      values.push(idx)
    }
  }
  return {
    type: expectedType ?? type,
    board: encodeBoardValues(values, '0', false)
  }
}

export interface FileImportResult {
  format: 'sdm' | 'opensudoku' | '1gsudoku'
  boards: string[]
  folderName: string | null
}

function stripBom(text: string): string {
  return text.startsWith('\uFEFF') ? text.slice(1) : text
}

/**
 * SDM format: one 81-char 9x9 puzzle per line (0 or . for empty).
 */
export function parseSdm(content: string): string[] {
  const lines = stripBom(content).split(/\r?\n/)
  const boards: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim()
    if (line.length === 0 || line.startsWith('#') || line.startsWith('//')) continue
    const parsed = parseSinglePuzzleString(line, GameType.Default9x9)
    if (parsed) {
      boards.push(parsed.board)
    }
  }
  return boards
}

export function boardsToSdm(boards: string[]): string {
  const lines: string[] = []
  for (let i = 0; i < boards.length; i++) {
    const b = boards[i].trim()
    if (b.length === 81) {
      lines.push(b.replace(/[.\-_]/g, '0'))
    }
  }
  return lines.join('\n')
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&#10;/g, '\n')
    .replace(/&#13;/g, '\r')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
}

/**
 * Matches Android OpenSudokuParser cell stream formats v1..v5 exactly:
 * v1: value|(digit,|-)+|editable|
 * v2: value|notes(1..3 digits)|{1,2}editable|
 * v3: value|notes(1..3 digits)|editable|
 * v4: value|notes1|notes2|editable|
 * v5: value|notes1|notes2|color|editable|
 */
function parseOpenSudokuCellStream(rawData: string): string | null {
  const data = decodeXmlEntities(rawData).trim()
  if (data.length === 81 && /^[0-9.\-_]{81}$/.test(data)) {
    const p = parseSinglePuzzleString(data, GameType.Default9x9)
    return p ? p.board : null
  }

  const header = /^version:\s*([1-5])\s+/.exec(data)
  if (!header) return null
  const version = parseInt(header[1], 10)
  let pattern: RegExp
  if (version === 1) {
    pattern = /^([0-9])\|(?:[0-9],|-)+\|([01])\|/
  } else if (version === 2) {
    pattern = /^([0-9])\|[0-9]{1,3}\|{1,2}([01])\|/
  } else if (version === 3) {
    pattern = /^([0-9])\|[0-9]{1,3}\|([01])\|/
  } else if (version === 4) {
    pattern = /^([0-9])\|[0-9]{1,3}\|[0-9]{1,3}\|([01])\|/
  } else {
    pattern = /^([0-9])\|[0-9]{1,3}\|[0-9]{1,3}\|[0-9]\|([01])\|/
  }

  let offset = header[0].length
  let board = ''
  for (let i = 0; i < 81; i++) {
    const m = pattern.exec(data.slice(offset))
    if (!m) return null
    const val = m[1]
    const editable = m[2] === '1'
    board += editable ? '0' : val
    offset += m[0].length
  }
  return offset === data.length ? board : null
}

function extractXmlAttr(tag: string, attrName: string): string | null {
  const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i')
  const m = re.exec(tag)
  if (!m) return null
  return m[1] !== undefined ? m[1] : (m[2] ?? null)
}

/**
 * OpenSudoku XML parser supporting <opensudoku version="1|2|3"> and <game ...>.
 */
export function parseOpenSudokuXml(content: string): FileImportResult {
  const clean = stripBom(content)
  let folderName: string | null = null
  const nameMatch = /<name>([^<]+)<\/name>/i.exec(clean)
  if (nameMatch && nameMatch[1].trim().length > 0) {
    folderName = nameMatch[1].trim()
  }
  const boards: string[] = []
  const gameRe = /<game\b[^>]*>/gi
  let m: RegExpExecArray | null = gameRe.exec(clean)
  while (m !== null) {
    const tag = m[0]
    const raw =
      extractXmlAttr(tag, 'original_values') ??
      extractXmlAttr(tag, 'cells_data') ??
      extractXmlAttr(tag, 'data')
    if (raw) {
      const board = parseOpenSudokuCellStream(raw)
      if (board) {
        boards.push(board)
      }
    }
    m = gameRe.exec(clean)
  }
  return { format: 'opensudoku', boards, folderName }
}

/**
 * 1gsudoku / Sudoku 10'000 XML parser (<onegravitysudoku><sudoku data="..."/>).
 */
export function parseGsudokuXml(content: string): FileImportResult {
  const clean = stripBom(content)
  const boards: string[] = []
  const re = /<sudoku\b[^>]*>/gi
  let m: RegExpExecArray | null = re.exec(clean)
  while (m !== null) {
    const data = extractXmlAttr(m[0], 'data')
    if (data) {
      const parsed = parseSinglePuzzleString(data, GameType.Default9x9)
      if (parsed) {
        boards.push(parsed.board)
      }
    }
    m = re.exec(clean)
  }
  return { format: '1gsudoku', boards, folderName: null }
}

export function autoDetectAndParseImportFile(content: string): FileImportResult {
  const lower = stripBom(content).toLowerCase()
  if (lower.includes('<opensudoku')) {
    return parseOpenSudokuXml(content)
  }
  if (lower.includes('<onegravitysudoku')) {
    return parseGsudokuXml(content)
  }
  return {
    format: 'sdm',
    boards: parseSdm(content),
    folderName: null
  }
}
