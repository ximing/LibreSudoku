import { digitToChar } from '../core/Codec'
import {
  BoardFontSize,
  Cage,
  Cell,
  CellCoord,
  Note
} from '../core/Types'
import { hexWithAlpha, ThemePalette } from '../theme/Palette'
import { boardPaint, sharedUi } from '../ui/LiveModel'

/**
 * Sudoku board rendered via ArkUI Canvas.
 * Supports 6x6, 9x9, 12x12 Classic & Killer cages, notes sub-grid, alternating box shading,
 * cross highlight, position lines, identical-digit highlight, smart-hint highlight,
 * error shake, cell pop, row/col/box completion wave shimmer, pause veil, and pinch-to-zoom on dense boards.
 */
@Component
export struct CeramicBoard {
  @Prop slotId: string = ''
  @StorageProp('uiTick') @Watch('redraw') uiTick: number = 0
  @Prop @Watch('resizeBoard') boardSize: number = 320
  @Prop @Watch('redraw') gridSize: number = 9
  @Prop @Watch('redraw') sectionHeight: number = 3
  @Prop @Watch('redraw') sectionWidth: number = 3
  @Prop @Watch('redraw') renderVersion: number = 0
  @Prop @Watch('redraw') selectedRow: number = -1
  @Prop @Watch('redraw') selectedCol: number = -1
  @Prop @Watch('redraw') highlightDigit: number = 0
  @Prop @Watch('redraw') positionLines: boolean = true
  @Prop @Watch('redraw') crossHighlight: boolean = false
  @Prop @Watch('redraw') highlightIdentical: boolean = true
  @Prop @Watch('redraw') showNotes: boolean = true
  @Prop @Watch('redraw') fontSizeMode: BoardFontSize = BoardFontSize.Auto
  @Prop @Watch('redraw') paused: boolean = false
  @Prop @Watch('redraw') showSolution: boolean = false
  @Prop @Watch('redraw') shimmerProgress: number = 0
  @Prop @Watch('redraw') shakeProgress: number = 0
  @Prop @Watch('redraw') popProgress: number = 0
  @Prop @Watch('resetZoom') zoomable: boolean = false

  grid: Cell[][] = []
  solvedValues: number[] = []
  notes: Note[] = []
  cages: Cage[] = []
  hintTarget: CellCoord | null = null
  hintHelpCells: CellCoord[] = []
  shimmerCells: CellCoord[] = []
  shimmerOrigin: CellCoord | null = null
  shakeCell: CellCoord | null = null
  popCell: CellCoord | null = null
  @Prop palette: ThemePalette = sharedUi.palette

  onCellTap: (row: number, col: number) => void = () => {}
  onCellLongPress: (row: number, col: number) => void = () => {}

  private settings: RenderingContextSettings = new RenderingContextSettings(true)
  private ctx: CanvasRenderingContext2D = new CanvasRenderingContext2D(this.settings)
  private canvasReady: boolean = false

  @State private zoomScale: number = 1.0
  @State private panX: number = 0
  @State private panY: number = 0
  private baseScale: number = 1.0
  private basePanX: number = 0
  private basePanY: number = 0
  private lastTouchX: number = 0
  private lastTouchY: number = 0
  private lastZoomKey: string = ''

  private applySlot(): void {
    if (this.slotId.length === 0) return
    const paint = boardPaint(this.slotId)
    if (!paint) return
    if (paint.grid.length > 0) this.grid = paint.grid
    this.solvedValues = paint.solvedValues
    this.notes = paint.notes
    this.cages = paint.cages
    this.hintTarget = paint.hintTarget
    this.hintHelpCells = paint.hintHelpCells
    this.shimmerCells = paint.shimmerCells
    this.shimmerOrigin = paint.shimmerOrigin
    this.shakeCell = paint.shakeCell
    this.popCell = paint.popCell
    if (paint.zoomKey.length > 0 && paint.zoomKey !== this.lastZoomKey) {
      this.lastZoomKey = paint.zoomKey
      this.resetZoom()
    }
  }

  // A resize can make a dense board readable at 1x. Reset the transform
  // when pinch gestures are removed, or the zoomed edges become unreachable.
  private resetZoom(): void {
    this.zoomScale = 1
    this.panX = 0
    this.panY = 0
  }

  private resizeBoard(): void {
    this.clampPan(this.panX, this.panY, this.zoomScale)
    this.redraw()
  }

  private redraw(): void {
    if (!this.canvasReady) return
    this.drawBoard()
  }

  private innerBoardVp(): number {
    return Math.max(120, this.boardSize - 4)
  }

  private hitCell(localX: number, localY: number): CellCoord | null {
    const inner = this.innerBoardVp()
    const cellVp = inner / this.gridSize
    const col = Math.floor(localX / cellVp)
    const row = Math.floor(localY / cellVp)
    if (row < 0 || row >= this.gridSize || col < 0 || col >= this.gridSize) return null
    return { row, col }
  }

  private digitFontVp(cellVp: number): number {
    let base = cellVp * (this.cages.length > 0 ? 0.54 : 0.61)
    if (this.fontSizeMode === BoardFontSize.Small) base = cellVp * 0.45
    else if (this.fontSizeMode === BoardFontSize.Medium) base = cellVp * 0.56
    else if (this.fontSizeMode === BoardFontSize.Large) base = cellVp * 0.68
    return Math.max(6, base)
  }

  private drawRoundedRect(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    const rad = Math.min(r, w / 2, h / 2)
    c.beginPath()
    c.moveTo(x + rad, y)
    c.lineTo(x + w - rad, y)
    c.arcTo(x + w, y, x + w, y + rad, rad)
    c.lineTo(x + w, y + h - rad)
    c.arcTo(x + w, y + h, x + w - rad, y + h, rad)
    c.lineTo(x + rad, y + h)
    c.arcTo(x, y + h, x, y + h - rad, rad)
    c.lineTo(x, y + rad)
    c.arcTo(x, y, x + rad, y, rad)
    c.closePath()
  }

  private drawBoard(): void {
    this.applySlot()
    const c = this.ctx
    const size = this.gridSize
    const dim = this.innerBoardVp()
    const pal = boardPaint(this.slotId)?.palette ?? this.palette
    if (!pal || size <= 0 || dim <= 0) return

    c.clearRect(0, 0, dim, dim)
    const cellVp = dim / size

    c.save()
    this.drawRoundedRect(c, 0, 0, dim, dim, 12)
    c.clip()

    // 1. Base cell fill
    c.fillStyle = pal.boardCell
    c.fillRect(0, 0, dim, dim)

    // 2. Alternating box shading OR Android-parity static cross-box highlight (skips 6x6)
    const useCross = this.crossHighlight && size !== 6
    for (let br = 0; br < size; br += this.sectionHeight) {
      for (let bc = 0; bc < size; bc += this.sectionWidth) {
        const boxRow = Math.floor(br / this.sectionHeight)
        const boxCol = Math.floor(bc / this.sectionWidth)
        if (useCross) {
          if ((boxRow + boxCol) % 2 === 0) {
            c.fillStyle = pal.boardPeer
            c.fillRect(bc * cellVp, br * cellVp, this.sectionWidth * cellVp, this.sectionHeight * cellVp)
          }
        } else if ((boxRow + boxCol) % 2 === 1) {
          c.fillStyle = pal.boardAltBox
          c.fillRect(bc * cellVp, br * cellVp, this.sectionWidth * cellVp, this.sectionHeight * cellVp)
        }
      }
    }

    // Determine active highlight value (from digit-first OR selected cell)
    let activeDigit = this.highlightDigit
    if (
      activeDigit === 0 &&
      this.selectedRow >= 0 &&
      this.selectedCol >= 0 &&
      this.selectedRow < this.grid.length &&
      this.selectedCol < this.grid[this.selectedRow].length
    ) {
      activeDigit = this.grid[this.selectedRow][this.selectedCol].value
    }

    const hintSet = new Set<number>()
    for (let i = 0; i < this.hintHelpCells.length; i++) {
      hintSet.add(this.hintHelpCells[i].row * size + this.hintHelpCells[i].col)
    }

    // 3. Position lines (row, col, box of selected cell)
    if (this.positionLines && this.selectedRow >= 0 && this.selectedCol >= 0) {
      const selBoxR = Math.floor(this.selectedRow / this.sectionHeight)
      const selBoxC = Math.floor(this.selectedCol / this.sectionWidth)
      c.fillStyle = pal.boardPeer
      for (let r = 0; r < size; r++) {
        for (let col = 0; col < size; col++) {
          const sameBox =
            Math.floor(r / this.sectionHeight) === selBoxR &&
            Math.floor(col / this.sectionWidth) === selBoxC
          if (r === this.selectedRow || col === this.selectedCol || sameBox) {
            c.fillRect(col * cellVp, r * cellVp, cellVp, cellVp)
          }
        }
      }
    }

    // 4. Cell state highlights (same digit, hint cells, errors, selected cell)
    for (let r = 0; r < this.grid.length; r++) {
      for (let col = 0; col < this.grid[r].length; col++) {
        const cell = this.grid[r][col]
        const x = col * cellVp
        const y = r * cellVp
        const isSelected = r === this.selectedRow && col === this.selectedCol

        if (this.highlightIdentical && activeDigit > 0 && cell.value === activeDigit) {
          c.fillStyle = pal.boardSameDigit
          c.fillRect(x, y, cellVp, cellVp)
        }
        if (hintSet.has(r * size + col)) {
          c.fillStyle = pal.boardHint
          c.fillRect(x, y, cellVp, cellVp)
        }
        if (cell.error && !this.showSolution) {
          c.fillStyle = pal.boardErrorBg
          c.fillRect(x, y, cellVp, cellVp)
        }
        if (isSelected && (!cell.error || this.showSolution)) {
          c.fillStyle = pal.boardSelected
          c.fillRect(x, y, cellVp, cellVp)
        }
      }
    }

    // 5. Completion wave shimmer
    if (this.shimmerProgress > 0 && this.shimmerProgress < 1 && this.shimmerCells.length > 0) {
      const origR = this.shimmerOrigin ? this.shimmerOrigin.row : 0
      const origC = this.shimmerOrigin ? this.shimmerOrigin.col : 0
      let maxDist = 1
      for (let i = 0; i < this.shimmerCells.length; i++) {
        const d = Math.abs(this.shimmerCells[i].row - origR) + Math.abs(this.shimmerCells[i].col - origC)
        if (d > maxDist) maxDist = d
      }
      for (let i = 0; i < this.shimmerCells.length; i++) {
        const sc = this.shimmerCells[i]
        const d = Math.abs(sc.row - origR) + Math.abs(sc.col - origC)
        const delay = (d / maxDist) * 0.55
        const localPhase = (this.shimmerProgress - delay) / 0.45
        if (localPhase > 0 && localPhase < 1) {
          const intensity = Math.sin(localPhase * Math.PI)
          c.fillStyle = hexWithAlpha(pal.primary, 0.34 * intensity)
          c.fillRect(sc.col * cellVp, sc.row * cellVp, cellVp, cellVp)
          c.strokeStyle = hexWithAlpha(pal.primary, 0.72 * intensity)
          c.lineWidth = 1.4
          c.strokeRect(sc.col * cellVp + 1, sc.row * cellVp + 1, cellVp - 2, cellVp - 2)
        }
      }
    }

    // 6. Killer Sudoku dashed cages & corner sum labels
    if (this.cages.length > 0 && !this.paused) {
      this.drawKillerCages(c, cellVp, pal)
    }

    // 7. Grid lines (thin inner, thick box dividers)
    c.strokeStyle = pal.boardThinLine
    c.lineWidth = 0.65
    for (let i = 1; i < size; i++) {
      if (i % this.sectionWidth !== 0) {
        const x = i * cellVp
        c.beginPath()
        c.moveTo(x, 0)
        c.lineTo(x, dim)
        c.stroke()
      }
      if (i % this.sectionHeight !== 0) {
        const y = i * cellVp
        c.beginPath()
        c.moveTo(0, y)
        c.lineTo(dim, y)
        c.stroke()
      }
    }

    c.strokeStyle = pal.boardThickLine
    c.lineWidth = 1.6
    for (let xIdx = this.sectionWidth; xIdx < size; xIdx += this.sectionWidth) {
      const x = xIdx * cellVp
      c.beginPath()
      c.moveTo(x, 0)
      c.lineTo(x, dim)
      c.stroke()
    }
    for (let yIdx = this.sectionHeight; yIdx < size; yIdx += this.sectionHeight) {
      const y = yIdx * cellVp
      c.beginPath()
      c.moveTo(0, y)
      c.lineTo(dim, y)
      c.stroke()
    }

    // 8. Selected cell & hint target crisp focus ring
    if (this.hintTarget) {
      c.strokeStyle = pal.secondary
      c.lineWidth = 2.4
      c.strokeRect(
        this.hintTarget.col * cellVp + 1.5,
        this.hintTarget.row * cellVp + 1.5,
        cellVp - 3,
        cellVp - 3
      )
    }
    if (this.selectedRow >= 0 && this.selectedCol >= 0) {
      c.strokeStyle = this.grid[this.selectedRow]?.[this.selectedCol]?.error && !this.showSolution ?
        pal.boardErrorText : pal.primary
      c.lineWidth = 2.2
      c.strokeRect(
        this.selectedCol * cellVp + 1.2,
        this.selectedRow * cellVp + 1.2,
        cellVp - 2.4,
        cellVp - 2.4
      )
    }

    // 9. Digits & Pencil Notes (hidden when paused)
    if (!this.paused) {
      // Canvas dimensions are vp but an explicit CSS px font is physical pixels.
      const fontPx = Math.round(this.getUIContext().vp2px(this.digitFontVp(cellVp)))
      c.textAlign = 'center'
      c.textBaseline = 'middle'

      for (let r = 0; r < this.grid.length; r++) {
        for (let col = 0; col < this.grid[r].length; col++) {
          const cell = this.grid[r][col]
          const displayVal =
            this.showSolution && this.solvedValues.length === size * size
              ? this.solvedValues[r * size + col]
              : cell.value
          if (displayVal <= 0) continue

          const cx = col * cellVp + cellVp / 2
          const cy = r * cellVp + cellVp / 2 + (this.cages.length > 0 ? cellVp * 0.075 : 0.5)

          let dx = 0
          if (
            this.shakeProgress > 0 &&
            this.shakeProgress < 1 &&
            this.shakeCell &&
            this.shakeCell.row === r &&
            this.shakeCell.col === col
          ) {
            dx = Math.sin(this.shakeProgress * Math.PI * 6) * (1 - this.shakeProgress) * 6
          }

          let scale = 1.0
          if (
            this.popProgress > 0 &&
            this.popProgress < 1 &&
            this.popCell &&
            this.popCell.row === r &&
            this.popCell.col === col
          ) {
            scale = this.popProgress < 0.5
              ? 0.75 + (this.popProgress / 0.5) * 0.37
              : 1.12 - ((this.popProgress - 0.5) / 0.5) * 0.12
          }

          c.save()
          c.translate(cx + dx, cy)
          if (scale !== 1.0) c.scale(scale, scale)

          if (cell.locked) {
            c.fillStyle = pal.boardLockedText
            c.font = `600 ${fontPx}px sans-serif`
          } else if (cell.error && !this.showSolution) {
            c.fillStyle = pal.boardErrorText
            c.font = `600 ${fontPx}px sans-serif`
          } else {
            c.fillStyle = pal.boardUserText
            c.font = `500 ${fontPx}px sans-serif`
          }
          c.fillText(digitToChar(displayVal, true), 0, 0)
          c.restore()
        }
      }

      // Notes sub-grid
      if (this.showNotes && !this.showSolution && this.notes.length > 0) {
        const subCols = this.sectionWidth
        const subRows = Math.ceil(size / subCols)
        const noteFont = Math.round(this.getUIContext().vp2px(cellVp / (subRows + 0.9)))
        const killerTopOffset = this.cages.length > 0 ? cellVp * 0.24 : 0
        const usableH = cellVp - killerTopOffset - 2
        const subW = (cellVp - 4) / subCols
        const subH = usableH / subRows

        for (let i = 0; i < this.notes.length; i++) {
          const n = this.notes[i]
          if (n.row >= this.grid.length || n.col >= this.grid[n.row].length) continue
          if (this.grid[n.row][n.col].value !== 0) continue
          const slot = n.value - 1
          const sr = Math.floor(slot / subCols)
          const sc = slot % subCols
          const nx = n.col * cellVp + 2 + sc * subW + subW / 2
          const ny = n.row * cellVp + killerTopOffset + 1 + sr * subH + subH / 2

          if (activeDigit > 0 && n.value === activeDigit) {
            c.fillStyle = hexWithAlpha(pal.primary, 0.28)
            c.beginPath()
            c.arc(nx, ny, Math.min(subW, subH) * 0.44, 0, Math.PI * 2)
            c.fill()
            c.fillStyle = pal.primary
            c.font = `700 ${noteFont}px sans-serif`
          } else {
            c.fillStyle = pal.boardNoteText
            c.font = `500 ${noteFont}px sans-serif`
          }
          c.fillText(digitToChar(n.value, true), nx, ny + 0.5)
        }
      }
    }

    // 10. Crisp rounded outer border frame
    c.restore()
    c.strokeStyle = pal.boardThickLine
    c.lineWidth = 2.2
    this.drawRoundedRect(c, 1.1, 1.1, dim - 2.2, dim - 2.2, 12)
    c.stroke()
  }

  private drawKillerCages(c: CanvasRenderingContext2D, cellVp: number, pal: ThemePalette): void {
    const pad = Math.max(2.2, cellVp * 0.08)
    const sumFont = Math.max(5, cellVp * 0.225)
    const sumPixels = Math.round(this.getUIContext().vp2px(sumFont))

    c.save()
    c.strokeStyle = pal.boardCageLine
    c.lineWidth = 1.0
    c.setLineDash([3, 2.5])

    for (let i = 0; i < this.cages.length; i++) {
      const cage = this.cages[i]
      if (cage.cells.length === 0) continue
      const memberSet = new Set<string>()
      let topLeft: CellCoord = cage.cells[0]
      for (let j = 0; j < cage.cells.length; j++) {
        const cell = cage.cells[j]
        memberSet.add(`${cell.row},${cell.col}`)
        if (cell.row < topLeft.row || (cell.row === topLeft.row && cell.col < topLeft.col)) {
          topLeft = cell
        }
      }

      for (let j = 0; j < cage.cells.length; j++) {
        const cell = cage.cells[j]
        const x0 = cell.col * cellVp
        const y0 = cell.row * cellVp
        const x1 = x0 + cellVp
        const y1 = y0 + cellVp

        const hasTop = memberSet.has(`${cell.row - 1},${cell.col}`)
        const hasBot = memberSet.has(`${cell.row + 1},${cell.col}`)
        const hasLeft = memberSet.has(`${cell.row},${cell.col - 1}`)
        const hasRight = memberSet.has(`${cell.row},${cell.col + 1}`)

        const leftEdge = hasLeft ? x0 : x0 + pad
        const rightEdge = hasRight ? x1 : x1 - pad
        const topEdge = hasTop ? y0 : y0 + pad
        const botEdge = hasBot ? y1 : y1 - pad

        if (!hasTop) {
          c.beginPath()
          c.moveTo(leftEdge, topEdge)
          c.lineTo(rightEdge, topEdge)
          c.stroke()
        }
        if (!hasBot) {
          c.beginPath()
          c.moveTo(leftEdge, botEdge)
          c.lineTo(rightEdge, botEdge)
          c.stroke()
        }
        if (!hasLeft) {
          c.beginPath()
          c.moveTo(leftEdge, topEdge)
          c.lineTo(leftEdge, botEdge)
          c.stroke()
        }
        if (!hasRight) {
          c.beginPath()
          c.moveTo(rightEdge, topEdge)
          c.lineTo(rightEdge, botEdge)
          c.stroke()
        }
      }

      // Draw cage sum in top-left cell corner
      c.save()
      c.setLineDash([])
      const sx = topLeft.col * cellVp + pad + 1
      const sy = topLeft.row * cellVp + pad + 1
      c.fillStyle = pal.boardCell
      c.fillRect(sx - 1, sy - 1, sumFont * 1.55, sumFont + 1)
      c.fillStyle = pal.boardCageLine
      c.font = `600 ${sumPixels}px sans-serif`
      c.textAlign = 'left'
      c.textBaseline = 'top'
      c.fillText(`${cage.sum}`, sx, sy - 0.5)
      c.restore()
    }
    c.restore()
  }

  private clampPan(nx: number, ny: number, scale: number): void {
    const maxOffset = (this.innerBoardVp() * (scale - 1)) / 2
    this.panX = Math.max(-maxOffset, Math.min(maxOffset, nx))
    this.panY = Math.max(-maxOffset, Math.min(maxOffset, ny))
  }

  build() {
    Stack({ alignContent: Alignment.Center }) {
      Column() {
        Canvas(this.ctx)
          .width(this.innerBoardVp())
          .height(this.innerBoardVp())
          .onAreaChange(() => { this.redraw() })
          .onReady(() => {
            this.canvasReady = true
            this.drawBoard()
          })
          .onTouch((event: TouchEvent) => {
            if (event.touches.length > 0) {
              this.lastTouchX = event.touches[0].x
              this.lastTouchY = event.touches[0].y
            }
          })
          .gesture(
            GestureGroup(
              GestureMode.Exclusive,
              LongPressGesture({ duration: 500 })
                .onAction(() => {
                  const hit = this.hitCell(this.lastTouchX, this.lastTouchY)
                  if (hit) this.onCellLongPress(hit.row, hit.col)
                }),
              TapGesture()
                .onAction((event: GestureEvent) => {
                  const finger = event.fingerList.length > 0 ? event.fingerList[0] : null
                  const lx = finger ? finger.localX : this.lastTouchX
                  const ly = finger ? finger.localY : this.lastTouchY
                  const hit = this.hitCell(lx, ly)
                  if (hit) this.onCellTap(hit.row, hit.col)
                })
            )
          )
      }
      .scale({
        x: this.paused ? 0.90 : this.zoomScale,
        y: this.paused ? 0.90 : this.zoomScale
      })
      .blur(this.paused ? 10 : 0)
      .animation({ duration: 220, curve: Curve.EaseInOut })
      .translate({ x: this.panX, y: this.panY })
      .gesture(
        this.zoomable
          ? GestureGroup(
              GestureMode.Parallel,
              PinchGesture({ fingers: 2 })
                .onActionStart(() => {
                  this.baseScale = this.zoomScale
                })
                .onActionUpdate((e: GestureEvent) => {
                  const next = Math.max(1.0, Math.min(3.0, this.baseScale * e.scale))
                  this.zoomScale = next
                  this.clampPan(this.panX, this.panY, next)
                }),
              PanGesture({ fingers: 1 })
                .onActionStart(() => {
                  this.basePanX = this.panX
                  this.basePanY = this.panY
                })
                .onActionUpdate((e: GestureEvent) => {
                  if (this.zoomScale <= 1.02) return
                  this.clampPan(this.basePanX + e.offsetX, this.basePanY + e.offsetY, this.zoomScale)
                })
            )
          : undefined
      )

      if (this.zoomable && this.zoomScale > 1.05) {
        Button('1×')
          .fontSize(11)
          .fontWeight(FontWeight.Bold)
          .width(40).height(40)
          .padding({ left: 10, right: 10 })
          .backgroundColor(this.palette.primaryContainer)
          .fontColor(this.palette.onPrimaryContainer)
          .position({ x: this.boardSize - 46, y: 6 })
          .onClick(() => { this.resetZoom() })
      }
    }
    .width(this.boardSize)
    .height(this.boardSize)
    .padding(2)
    .clip(true)
    .backgroundColor(this.palette.boardFrame)
    .borderRadius(14)
    .shadow({
      radius: 12,
      color: this.palette.isDark ? '#44000000' : '#0C112239',
      offsetX: 0,
      offsetY: 3
    })
  }
}
