import { decodeBoardValues, digitToChar } from '../core/Codec'
import { GameType, getBoardSpec } from '../core/Types'
import { ThemePalette } from '../theme/Palette'
import { sharedUi } from '../ui/LiveModel'

/**
 * Lightweight miniature Sudoku board renderer for Lobby, History, Folders, Import, and Theme previews.
 */
@Component
export struct BoardPreview {
  @Prop @Watch('redraw') boardString: string = ''
  @Prop @Watch('redraw') initialString: string = ''
  @Prop @Watch('redraw') gameType: GameType = GameType.Default9x9
  @Prop @Watch('redraw') previewSize: number = 88
  @Prop @Watch('redraw') themeKey: string = ''
  @StorageProp('uiTick') @Watch('redraw') uiTick: number = 0
  @Prop palette: ThemePalette = sharedUi.palette

  private settings: RenderingContextSettings = new RenderingContextSettings(true)
  private ctx: CanvasRenderingContext2D = new CanvasRenderingContext2D(this.settings)
  private ready: boolean = false

  private redraw(): void {
    if (!this.ready) return
    this.draw()
  }

  private draw(): void {
    const c = this.ctx
    const pal = this.uiTick > 0 ? sharedUi.palette : this.palette
    const dim = this.previewSize
    if (!pal || dim <= 0) return

    const spec = getBoardSpec(this.gameType)
    const size = spec.size
    const cellPx = dim / size
    const cur = decodeBoardValues(this.boardString, size)
    const init = decodeBoardValues(this.initialString.length > 0 ? this.initialString : this.boardString, size)

    c.clearRect(0, 0, dim, dim)
    c.fillStyle = pal.boardCell
    c.fillRect(0, 0, dim, dim)

    // Alternating box tint
    for (let br = 0; br < size; br += spec.sectionHeight) {
      for (let bc = 0; bc < size; bc += spec.sectionWidth) {
        const bR = Math.floor(br / spec.sectionHeight)
        const bC = Math.floor(bc / spec.sectionWidth)
        if ((bR + bC) % 2 === 1) {
          c.fillStyle = pal.boardAltBox
          c.fillRect(bc * cellPx, br * cellPx, spec.sectionWidth * cellPx, spec.sectionHeight * cellPx)
        }
      }
    }

    // Thin lines
    c.strokeStyle = pal.boardThinLine
    c.lineWidth = 0.5
    for (let i = 1; i < size; i++) {
      if (i % spec.sectionWidth !== 0) {
        c.beginPath()
        c.moveTo(i * cellPx, 0)
        c.lineTo(i * cellPx, dim)
        c.stroke()
      }
      if (i % spec.sectionHeight !== 0) {
        c.beginPath()
        c.moveTo(0, i * cellPx)
        c.lineTo(dim, i * cellPx)
        c.stroke()
      }
    }

    // Thick lines
    c.strokeStyle = pal.boardThickLine
    c.lineWidth = 1.1
    for (let i = spec.sectionWidth; i < size; i += spec.sectionWidth) {
      c.beginPath()
      c.moveTo(i * cellPx, 0)
      c.lineTo(i * cellPx, dim)
      c.stroke()
    }
    for (let i = spec.sectionHeight; i < size; i += spec.sectionHeight) {
      c.beginPath()
      c.moveTo(0, i * cellPx)
      c.lineTo(dim, i * cellPx)
      c.stroke()
    }

    // Digits
    const fontPx = Math.max(4, Math.round(this.getUIContext().vp2px(cellPx * 0.66)))
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    for (let r = 0; r < size; r++) {
      for (let col = 0; col < size; col++) {
        const idx = r * size + col
        const v = cur[idx]
        if (v <= 0) continue
        const isLocked = init[idx] !== 0
        c.fillStyle = isLocked ? pal.boardLockedText : pal.boardUserText
        c.font = `${isLocked ? 700 : 500} ${fontPx}px sans-serif`
        c.fillText(digitToChar(v, true), col * cellPx + cellPx / 2, r * cellPx + cellPx / 2 + 0.5)
      }
    }

    c.strokeStyle = pal.boardThickLine
    c.lineWidth = 1.4
    c.strokeRect(0.7, 0.7, dim - 1.4, dim - 1.4)
  }

  build() {
    Canvas(this.ctx)
      .width(this.previewSize)
      .height(this.previewSize)
      .borderRadius(8)
      .clip(true)
      .onAreaChange(() => { this.redraw() })
      .onReady(() => {
        this.ready = true
        this.draw()
      })
  }
}
