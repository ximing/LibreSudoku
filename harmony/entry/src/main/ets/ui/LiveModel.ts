import { ActiveGameState } from '../core/GameEngine'
import { CloudPersistedState } from '../core/CloudCodec'
import { createDefaultCloudState } from '../data/Repository'
import {
  AppSettings,
  BoardWithSavedGame,
  Cage,
  Cell,
  CellCoord,
  Folder,
  Note,
  RecordEntry,
  SavedGame,
  SudokuBoard,
  createDefaultSettings
} from '../core/Types'
import { AdaptiveLayoutPlan, HingeGeometry, computeAdaptiveLayout } from '../core/Viewport'
import { ThemePalette, buildThemePalette } from '../theme/Palette'

/**
 * Latest snapshots published by Index before it bumps AppStorage `uiTick`.
 * ArkUI copies undecorated component fields only on first mount, so screens
 * re-read this object whenever `uiTick` changes.
 */
export class LiveModel {
  game: ActiveGameState | null = null
  settings: AppSettings = createDefaultSettings()
  layout: AdaptiveLayoutPlan = computeAdaptiveLayout({
    width: 390,
    height: 844,
    insetTop: 38,
    insetBottom: 24,
    insetLeft: 0,
    insetRight: 0,
    hinge: new HingeGeometry(),
    isFolded: false,
    isHalfFolded: false
  }, 9)
  palette: ThemePalette = buildThemePalette(createDefaultSettings(), false)
  historyItems: BoardWithSavedGame[] = []
  folders: Folder[] = []
  recentFolderGames: BoardWithSavedGame[] = []
  boards: SudokuBoard[] = []
  savedGames: SavedGame[] = []
  records: RecordEntry[] = []
  activeGame: BoardWithSavedGame | null = null
  recentGames: BoardWithSavedGame[] = []
  cloudState: CloudPersistedState = createDefaultCloudState()
  gamesCompleted: number = 0
  currentStreak: number = 0
  bestTimeSec: number | null = null
  avgTimeSec: number | null = null
  importText: string = ''
  importToken: number = 0
  batchDone: number = 0
  batchTotal: number = 0
}

export const sharedUi: LiveModel = new LiveModel()

export class BoardPaint {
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
  palette: ThemePalette | null = null
  zoomKey: string = ''
}

const boardPaints: Map<string, BoardPaint> = new Map()

export function publishBoardPaint(id: string, paint: BoardPaint): void {
  boardPaints.set(id, paint)
}

export function boardPaint(id: string): BoardPaint | null {
  return boardPaints.get(id) ?? null
}

export function bumpUiTick(): void {
  const current = AppStorage.get<number>('uiTick') ?? 0
  AppStorage.setOrCreate('uiTick', current + 1)
}
