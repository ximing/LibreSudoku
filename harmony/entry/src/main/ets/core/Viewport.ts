/**
 * Multi-device adaptive layout engine for HarmonyOS:
 * - Straight phones (compact <350vp, standard 350-599vp)
 * - Foldables (outer screen, Pura X Max 1.4:1 wide foldable, unfolded dual-pane with vertical crease, half-folded tabletop with horizontal crease)
 * - Tablets (portrait & landscape dual-pane / master-detail)
 */

export interface DisplayRect {
  left: number
  top: number
  width: number
  height: number
}

export class HingeGeometry {
  x: number = 0
  y: number = 0
  width: number = 0
  height: number = 0
}

export type DeviceFormFactor =
  | 'phone-compact'
  | 'phone'
  | 'fold-wide'
  | 'fold-tabletop'
  | 'tablet-portrait'
  | 'tablet-landscape'

export type GameLayoutMode =
  | 'portrait-stacked'
  | 'split-horizontal'
  | 'tabletop-vertical'

export interface ViewportMetrics {
  width: number
  height: number
  insetTop: number
  insetBottom: number
  insetLeft: number
  insetRight: number
  hinge: HingeGeometry
  isFolded: boolean
  isHalfFolded: boolean
}

export interface AdaptiveLayoutPlan {
  formFactor: DeviceFormFactor
  gameLayout: GameLayoutMode
  useMasterDetail: boolean
  useTwoColumnLobby: boolean
  compactHud: boolean
  // Pane sizes in vp
  leftPaneWidth: number
  rightPaneWidth: number
  hingeGapX: number
  topPaneHeight: number
  bottomPaneHeight: number
  hingeGapY: number
  // Board & controls sizing
  boardSize: number
  keycapHeight: number
  toolbarHeight: number
  contentMaxWidth: number
  pagePaddingH: number
}

/**
 * Projects physical display crease rectangles into content-area vp coordinates.
 */
export function projectHinge(content: DisplayRect, creases: DisplayRect[], density: number): HingeGeometry {
  const hinge = new HingeGeometry()
  const safeDensity = density > 0 ? density : 1
  let best = 0
  for (let i = 0; i < creases.length; i++) {
    const r = creases[i]
    const vertical = r.height > r.width
    const x = r.left - content.left
    const y = r.top - content.top
    if (vertical) {
      if (y >= content.height || y + r.height <= 0) continue
    } else {
      if (x >= content.width || x + r.width <= 0) continue
    }
    const before = vertical ? x : y
    const after = vertical ? content.width - x - r.width : content.height - y - r.height
    const score = Math.min(before, after)
    if (score <= best) continue
    best = score
    hinge.x = vertical ? x / safeDensity : 0
    hinge.width = vertical ? Math.max(1, r.width / safeDensity) : 0
    hinge.y = vertical ? 0 : y / safeDensity
    hinge.height = vertical ? 0 : Math.max(1, r.height / safeDensity)
  }
  return hinge
}

export function computeKeyboardColumns(boardSize: number, gameLayout: GameLayoutMode, controlsHeight: number): number {
  if (gameLayout === 'split-horizontal') {
    if (boardSize === 12) return controlsHeight < 360 ? 6 : 4
    if (boardSize === 9) return controlsHeight < 360 ? 5 : 3
    return 3
  }
  if (gameLayout === 'tabletop-vertical') {
    if (boardSize === 12) return 6
    if (boardSize === 9) return 9
    return 6
  }
  // Portrait stacked (straight phone / portrait tablet)
  if (boardSize === 12) return 6
  if (boardSize === 9) return 9
  return 6
}

/**
 * Computes exact layout geometry for the current window and fold state so:
 * 1. Active play screen NEVER scrolls on phones, Pura X Max 1.4:1, unfolded foldables, tabletop, or tablets.
 * 2. Board never crosses a physical hinge/crease when split across hinge panes.
 * 3. Master-detail & two-column lobby engage cleanly on foldables (>= 600vp) and tablets (>= 840vp).
 */
export function computeAdaptiveLayout(metrics: ViewportMetrics, boardGridSize: number = 9): AdaptiveLayoutPlan {
  const safeW = Math.max(260, metrics.width - metrics.insetLeft - metrics.insetRight)
  const safeH = Math.max(360, metrics.height - metrics.insetTop - metrics.insetBottom)
  const aspect = safeW / safeH

  const hasHorizontalHinge =
    metrics.hinge.height > 0 &&
    metrics.hinge.y >= 200 &&
    (safeH - metrics.hinge.y - metrics.hinge.height) >= 190

  const hasVerticalHinge =
    metrics.hinge.width > 0 &&
    metrics.hinge.x >= 240 &&
    (safeW - metrics.hinge.x - metrics.hinge.width) >= 240

  // 1. Half-folded tabletop only. A fully open device can still report a
  // horizontal crease; aspect alone must not force the hover layout.
  if (hasHorizontalHinge && metrics.isHalfFolded) {
    const topH = Math.floor(metrics.hinge.y)
    const gapY = Math.ceil(metrics.hinge.height)
    const botH = Math.floor(safeH - topH - gapY)
    const padH = safeW >= 600 ? 24 : 16
    const maxBoardH = Math.max(180, topH - 72)
    const maxBoardW = Math.max(180, safeW - padH * 2)
    const boardSide = Math.floor(Math.min(maxBoardW, maxBoardH, 520))
    return {
      formFactor: 'fold-tabletop',
      gameLayout: 'tabletop-vertical',
      useMasterDetail: safeW >= 640,
      useTwoColumnLobby: safeW >= 640,
      compactHud: true,
      leftPaneWidth: safeW,
      rightPaneWidth: 0,
      hingeGapX: 0,
      topPaneHeight: topH,
      bottomPaneHeight: botH,
      hingeGapY: gapY,
      boardSize: boardSide,
      keycapHeight: botH < 240 ? 44 : 52,
      toolbarHeight: botH < 240 ? 42 : 48,
      contentMaxWidth: Math.min(safeW, 960),
      pagePaddingH: padH
    }
  }

  // 2. Determine FormFactor
  let formFactor: DeviceFormFactor = 'phone'
  if (safeW < 350) {
    formFactor = 'phone-compact'
  } else if (safeW >= 840 && aspect >= 1.05) {
    formFactor = 'tablet-landscape'
  } else if (safeW >= 720 && aspect < 1.05) {
    formFactor = 'tablet-portrait'
  } else if (safeW >= 560 || aspect > 1.05) {
    formFactor = 'fold-wide'
  } else {
    formFactor = 'phone'
  }

  const isWideSplit =
    hasVerticalHinge ||
    formFactor === 'tablet-landscape' ||
    (formFactor === 'fold-wide' && aspect > 1.05) ||
    (safeW >= 640 && safeH < 760)

  const pagePaddingH = safeW >= 840 ? 28 : (safeW >= 600 ? 20 : (safeW < 350 ? 10 : 14))
  const useMasterDetail = safeW >= 640
  const useTwoColumnLobby = safeW >= 620

  if (isWideSplit) {
    const innerW = safeW - pagePaddingH * 2
    let leftW: number
    let rightW: number
    let gapX: number

    if (hasVerticalHinge) {
      leftW = Math.max(240, Math.floor(metrics.hinge.x - pagePaddingH - 8))
      gapX = Math.ceil(metrics.hinge.width + 16)
      rightW = Math.max(220, Math.floor(safeW - metrics.hinge.x - metrics.hinge.width - pagePaddingH - 8))
    } else {
      gapX = safeW >= 840 ? 24 : 14
      const usable = innerW - gapX
      const rightCap = safeW >= 960 ? 400 : 340
      rightW = Math.min(rightCap, Math.max(230, Math.floor(usable * 0.42)))
      leftW = Math.max(240, usable - rightW)
    }

    const availBoardH = Math.max(220, safeH - 68) // top bar + vertical padding
    const boardCap = formFactor === 'tablet-landscape' ? 620 : 540
    const boardSide = Math.floor(Math.min(leftW - 8, availBoardH, boardCap))
    const compact = safeH < 520 || boardGridSize === 12

    return {
      formFactor,
      gameLayout: 'split-horizontal',
      useMasterDetail,
      useTwoColumnLobby,
      compactHud: compact,
      leftPaneWidth: leftW,
      rightPaneWidth: rightW,
      hingeGapX: gapX,
      topPaneHeight: safeH,
      bottomPaneHeight: 0,
      hingeGapY: 0,
      boardSize: boardSide,
      keycapHeight: compact ? 44 : 52,
      toolbarHeight: compact ? 42 : 48,
      contentMaxWidth: Math.min(safeW, 1160),
      pagePaddingH
    }
  }

  // Portrait stacked (straight phones, narrow outer fold screens, portrait tablets)
  const compact = safeH < 680 || safeW < 360 || boardGridSize === 12
  const keycapHeight = compact ? 46 : 54
  const toolbarHeight = compact ? 44 : 50
  const keyRows = boardGridSize === 12 ? 2 : 1
  const topBarAndHudH = compact ? 104 : 118
  const modeSlotH = 28
  const bottomControlsH = toolbarHeight + keyRows * keycapHeight + (keyRows > 1 ? 8 : 0) + 30
  const availBoardH = Math.max(210, safeH - topBarAndHudH - modeSlotH - bottomControlsH)
  const maxBoardW = Math.min(safeW - pagePaddingH * 2, formFactor === 'tablet-portrait' ? 560 : 500)
  const boardSide = Math.floor(Math.min(maxBoardW, availBoardH))

  return {
    formFactor,
    gameLayout: 'portrait-stacked',
    useMasterDetail,
    useTwoColumnLobby,
    compactHud: compact,
    leftPaneWidth: safeW,
    rightPaneWidth: 0,
    hingeGapX: 0,
    topPaneHeight: safeH,
    bottomPaneHeight: 0,
    hingeGapY: 0,
    boardSize: boardSide,
    keycapHeight,
    toolbarHeight,
    contentMaxWidth: Math.min(safeW, formFactor === 'tablet-portrait' ? 760 : 540),
    pagePaddingH
  }
}
