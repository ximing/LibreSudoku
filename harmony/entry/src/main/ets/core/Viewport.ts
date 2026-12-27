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
  useSideTabs: boolean
  hasVerticalHinge: boolean
  masterWidth: number
  detailWidth: number
  paneGap: number
  controlsWidth: number
  controlsHeight: number
  keyboardColumns: number
  modeHeight: number
  compactHud: boolean
  // Pane sizes in vp
  leftPaneWidth: number
  rightPaneWidth: number
  hingeGapX: number
  topPaneHeight: number
  gamePaneHeight: number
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

/**
 * Choose full-size keys first. A compact 9-board uses two centred rows when
 * the nine 40 vp hit areas (plus four vp gutters) won't fit in one row.
 */
export function computeKeyboardColumns(size: number, mode: GameLayoutMode, height: number,
  width: number = 520): number {
  const capacity = Math.max(1, Math.floor((width + 4) / 44))
  if (mode === 'split-horizontal' && height >= 240) {
    return Math.min(capacity, size === 12 ? 4 : 3)
  }
  if (size === 9) return capacity >= 9 && mode !== 'split-horizontal' ? 9 : Math.min(capacity, 5)
  if (size === 12 && capacity < 6) return Math.min(4, capacity)
  if (size === 6 && capacity < 6) return Math.min(3, capacity)
  return 6
}

export const RAIL_WIDTH = 80
export const HEADER_HEIGHT = 48
export const HUD_HEIGHT = 40
export const MODE_HEIGHT = 28
export const KEY_ROW_GAP = 6
export const TOOL_GAP = 8

/** Compute all app and game dimensions in safe-area vp. Hinge coordinates
 * already refer to the content origin, so don't subtract the insets twice. */
export function computeAdaptiveLayout(metrics: ViewportMetrics, boardGridSize: number = 9,
  showTabs: boolean = false): AdaptiveLayoutPlan {
  const w = Math.floor(metrics.width - metrics.insetLeft - metrics.insetRight)
  const h = Math.floor(metrics.height - metrics.insetTop - metrics.insetBottom)
  const safeW = Math.max(1, w)
  const safeH = Math.max(1, h)
  const hinge = metrics.hinge
  const hingeLeft = Math.floor(hinge.x)
  const hingeRight = Math.ceil(hinge.x + hinge.width)
  const hingeTop = Math.floor(hinge.y)
  const hingeBottom = Math.ceil(hinge.y + hinge.height)
  const vertical = !metrics.isFolded && hinge.width > 0 && hingeLeft >= 240 && safeW - hingeRight >= 240
  // On a narrow tabletop, 12 digits need three rows of four instead of two rows of six.
  const minControlsPane = boardGridSize === 12 && safeW < 284 ? 236 : 190
  const tabletop = !metrics.isFolded && metrics.isHalfFolded && hinge.height > 0 &&
    hingeTop >= 200 && safeH - hingeBottom >= minControlsPane
  const rail = showTabs && safeW >= 840 && safeH >= 360 && !vertical && !tabletop
  const pageW = safeW - (rail ? RAIL_WIDTH : 0)
  const pad = vertical ? 16 : (pageW >= 840 ? 32 : (pageW >= 600 ? 24 : (pageW < 350 ? 12 : 16)))
  const dual = pageW >= 600 || vertical
  const maxW = vertical ? pageW : Math.min(pageW, dual ? 1160 : 540)
  const gap = vertical ? hingeRight - hingeLeft + 16 : (pageW >= 840 ? 24 : 16)
  const inner = Math.max(1, maxW - 2 * pad)
  const master = vertical ? hingeLeft - pad - 8 : Math.floor((inner - gap) * 0.46)
  const detail = dual ? inner - gap - master : inner

  const landscape = safeW > safeH * 1.05
  const split = vertical || (safeW >= 480 && landscape) || (safeW >= 600 && safeH < 760)
  let form: DeviceFormFactor = safeW < 350 ? 'phone-compact' : 'phone'
  if (tabletop) form = 'fold-tabletop'
  else if (vertical) form = 'fold-wide'
  else if (safeW >= 840 && landscape) form = 'tablet-landscape'
  else if (safeW >= 720 && !landscape) form = 'tablet-portrait'
  else if (safeW >= 600 || split) form = 'fold-wide'

  const mode: GameLayoutMode = tabletop ? 'tabletop-vertical' :
    (split ? 'split-horizontal' : 'portrait-stacked')
  const stacked = mode === 'portrait-stacked'
  const gameWidth = safeW - 2 * pad
  const gapX = mode === 'split-horizontal' ? gap : 0
  const room = gameWidth - gapX
  const right = mode === 'split-horizontal' ?
    (vertical ? safeW - hingeRight - pad - 8 : Math.min(400, Math.max(216, Math.floor(room * 0.42)))) : 0
  const left = room - right
  const top = tabletop ? hingeTop : safeH
  // Resizable windows can briefly be shorter than a usable board + keypad.
  // Only those windows need a scrollable play area. Keep real pane sizes for
  // the other screens and never move content over a tabletop hinge.
  const gamePaneHeight = tabletop ? top : Math.max(top, stacked ? 480 : 264)
  const bottom = tabletop ? safeH - hingeBottom : 0
  const controlsWidth = Math.max(1, right || Math.min(gameWidth, 560))
  // Reserved space matches the header, HUD, mode, spacing and bottom insets in GameView.
  const area = tabletop ? bottom - 16 : (stacked ? gamePaneHeight - HEADER_HEIGHT - 20 : gamePaneHeight - 16)
  const modeHeight = !stacked && area < 226 ? 0 : MODE_HEIGHT
  const available = area - HUD_HEIGHT - modeHeight
  const columns = computeKeyboardColumns(boardGridSize, mode, available, controlsWidth)
  const rows = Math.ceil(boardGridSize / columns)
  const compact = stacked ? safeH < 690 : area < 350
  const preferredKey = compact ? 48 : (safeW >= 600 ? 68 : 56)
  const wantedToolbar = compact ? 48 : 56
  const gaps = TOOL_GAP + (rows - 1) * KEY_ROW_GAP
  const budget = stacked ? available - Math.min(240, Math.floor(available / 2)) : available
  const toolbar = Math.max(40, Math.min(wantedToolbar, budget - rows * 40 - gaps))
  const key = Math.max(40, Math.min(preferredKey, Math.floor((budget - toolbar - gaps) / rows)))
  const controlsHeight = toolbar + rows * key + gaps
  const stageHeight = stacked ? available - controlsHeight : gamePaneHeight - HEADER_HEIGHT - 12
  const boardSize = Math.max(1, Math.min(left, stageHeight, stacked ? 560 : 620))

  return {
    formFactor: form,
    gameLayout: mode,
    useMasterDetail: dual,
    useTwoColumnLobby: dual,
    useSideTabs: rail,
    hasVerticalHinge: vertical,
    compactHud: compact,
    masterWidth: dual ? master : inner,
    detailWidth: detail,
    paneGap: dual ? gap : 0,
    leftPaneWidth: left,
    rightPaneWidth: right,
    hingeGapX: gapX,
    topPaneHeight: top,
    gamePaneHeight,
    bottomPaneHeight: bottom,
    hingeGapY: tabletop ? hingeBottom - hingeTop : 0,
    boardSize,
    controlsWidth,
    controlsHeight,
    modeHeight,
    keyboardColumns: columns,
    keycapHeight: key,
    toolbarHeight: toolbar,
    contentMaxWidth: maxW,
    pagePaddingH: pad
  }
}
