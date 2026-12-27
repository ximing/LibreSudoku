export enum GameType {
  Unspecified = 'Unspecified',
  Default6x6 = 'Default6x6',
  Default9x9 = 'Default9x9',
  Default12x12 = 'Default12x12',
  Killer6x6 = 'Killer6x6',
  Killer9x9 = 'Killer9x9',
  Killer12x12 = 'Killer12x12'
}

export enum GameDifficulty {
  Unspecified = 'Unspecified',
  Simple = 'Simple',
  Easy = 'Easy',
  Moderate = 'Moderate',
  Hard = 'Hard',
  Challenge = 'Challenge',
  Custom = 'Custom'
}

export const PLAYABLE_GAME_TYPES: GameType[] = [
  GameType.Default9x9,
  GameType.Default6x6,
  GameType.Default12x12,
  GameType.Killer9x9,
  GameType.Killer6x6,
  GameType.Killer12x12
]

export const CLASSIC_GAME_TYPES: GameType[] = [
  GameType.Default9x9,
  GameType.Default6x6,
  GameType.Default12x12
]

export const PLAYABLE_DIFFICULTIES: GameDifficulty[] = [
  GameDifficulty.Easy,
  GameDifficulty.Moderate,
  GameDifficulty.Hard,
  GameDifficulty.Challenge
]

export const ALL_FILTER_DIFFICULTIES: GameDifficulty[] = [
  GameDifficulty.Easy,
  GameDifficulty.Moderate,
  GameDifficulty.Hard,
  GameDifficulty.Challenge,
  GameDifficulty.Custom
]

export interface BoardSpec {
  type: GameType
  size: number
  sectionHeight: number
  sectionWidth: number
  isKiller: boolean
}

export function getBoardSpec(type: GameType): BoardSpec {
  switch (type) {
    case GameType.Default6x6:
      return { type, size: 6, sectionHeight: 2, sectionWidth: 3, isKiller: false }
    case GameType.Default12x12:
      return { type, size: 12, sectionHeight: 3, sectionWidth: 4, isKiller: false }
    case GameType.Killer6x6:
      return { type, size: 6, sectionHeight: 2, sectionWidth: 3, isKiller: true }
    case GameType.Killer9x9:
      return { type, size: 9, sectionHeight: 3, sectionWidth: 3, isKiller: true }
    case GameType.Killer12x12:
      return { type, size: 12, sectionHeight: 3, sectionWidth: 4, isKiller: true }
    case GameType.Default9x9:
    default:
      return { type: GameType.Default9x9, size: 9, sectionHeight: 3, sectionWidth: 3, isKiller: false }
  }
}

export function isKillerType(type: GameType): boolean {
  return type === GameType.Killer6x6 || type === GameType.Killer9x9 || type === GameType.Killer12x12
}

export function baseClassicType(type: GameType): GameType {
  if (type === GameType.Killer6x6) return GameType.Default6x6
  if (type === GameType.Killer12x12) return GameType.Default12x12
  if (type === GameType.Killer9x9) return GameType.Default9x9
  return type
}

export function difficultyStars(diff: GameDifficulty): number {
  switch (diff) {
    case GameDifficulty.Simple:
    case GameDifficulty.Easy:
      return 1
    case GameDifficulty.Moderate:
      return 2
    case GameDifficulty.Hard:
      return 3
    case GameDifficulty.Challenge:
      return 4
    default:
      return 0
  }
}

export interface CellCoord {
  row: number
  col: number
}

export interface Cell {
  row: number
  col: number
  value: number
  error: boolean
  locked: boolean
}

export interface Note {
  row: number
  col: number
  value: number
}

export interface Cage {
  id: number
  sum: number
  cells: CellCoord[]
}

export interface TechniqueCountEntry {
  name: string
  count: number
}

export interface RatingMetadata {
  version: string
  tier: string
  techniqueCounts: TechniqueCountEntry[]
  logicallySolved: boolean
  effortScore: number
  scorePolicy: string
}

export interface SudokuBoard {
  uid: number
  initialBoard: string
  solvedBoard: string
  difficulty: GameDifficulty
  type: GameType
  folderId: number | null
  killerCages: string | null
  ratingMetadata: RatingMetadata | null
}

export interface SavedGame {
  uid: number
  currentBoard: string
  notes: string
  timerSec: number
  completed: boolean
  giveUp: boolean
  mistakes: number
  canContinue: boolean
  lastPlayed: number | null
  startedAt: number | null
  finishedAt: number | null
}

export interface RecordEntry {
  boardUid: number
  type: GameType
  difficulty: GameDifficulty
  date: number
  timeSec: number
}

export interface Folder {
  uid: number
  name: string
  createdAt: number
}

export interface BoardWithSavedGame {
  board: SudokuBoard
  savedGame: SavedGame | null
}

export interface DailyChallengeEntry {
  dateIso: string
  boardUid: number
}

export enum DarkThemeMode {
  FollowSystem = 0,
  Light = 1,
  Dark = 2
}

export enum PaletteStyle {
  TonalSpot = 0,
  Neutral = 1,
  Vibrant = 2,
  Expressive = 3,
  Rainbow = 4,
  FruitSalad = 5,
  Monochrome = 6,
  Fidelity = 7,
  Content = 8
}

export enum BoardFontSize {
  Auto = 0,
  Small = 1,
  Medium = 2,
  Large = 3
}

export enum InputMethod {
  CellFirst = 0,
  DigitFirst = 1
}

export enum MistakesMethod {
  Off = 0,
  RuleViolations = 1,
  CompareSolution = 2
}

export interface AdvancedHintSettings {
  enabled: boolean
  checkWrongValue: boolean
  fullHouse: boolean
  nakedSingle: boolean
  hiddenSingle: boolean
}

export type AppLangCode = 'system' | 'zh' | 'en'

export interface AppSettings {
  // Appearance
  darkTheme: DarkThemeMode
  dynamicColors: boolean
  seedColorHex: string
  paletteStyle: PaletteStyle
  amoledBlack: boolean
  dateFormat: string
  // Board theme
  monetSudokuBoard: boolean
  positionLines: boolean
  crossHighlight: boolean
  boardFontSize: BoardFontSize
  // Gameplay
  inputMethod: InputMethod
  funKeyboardOverNumbers: boolean
  mistakesLimit: boolean
  disableHints: boolean
  soundEffectsEnabled: boolean
  showTimer: boolean
  resetTimerOnRestart: boolean
  // Assistance
  mistakesMethod: MistakesMethod
  highlightIdentical: boolean
  remainingUses: boolean
  autoEraseNotes: boolean
  // Advanced hint
  advancedHint: AdvancedHintSettings
  // Language
  language: AppLangCode
  // Other
  saveLastSelectedDifficultyType: boolean
  lastSelectedDifficulty: GameDifficulty
  lastSelectedType: GameType
  keepScreenOn: boolean
  firstLaunch: boolean
  firstGame: boolean
  showStatsTip: boolean
  showStreakTip: boolean
  // Daily challenge persistence
  dailyChallengeEntry: DailyChallengeEntry | null
  dailyCompletedDates: string[]
  lastLocalBackupAt: number | null
}

export function createDefaultSettings(): AppSettings {
  return {
    darkTheme: DarkThemeMode.FollowSystem,
    dynamicColors: false,
    seedColorHex: '#2E7D4F',
    paletteStyle: PaletteStyle.TonalSpot,
    amoledBlack: false,
    dateFormat: '',
    monetSudokuBoard: true,
    positionLines: true,
    crossHighlight: false,
    boardFontSize: BoardFontSize.Auto,
    inputMethod: InputMethod.DigitFirst,
    funKeyboardOverNumbers: false,
    mistakesLimit: false,
    disableHints: false,
    soundEffectsEnabled: true,
    showTimer: true,
    resetTimerOnRestart: true,
    mistakesMethod: MistakesMethod.RuleViolations,
    highlightIdentical: true,
    remainingUses: true,
    autoEraseNotes: true,
    advancedHint: {
      enabled: false,
      checkWrongValue: true,
      fullHouse: true,
      nakedSingle: true,
      hiddenSingle: true
    },
    language: 'system',
    saveLastSelectedDifficultyType: true,
    lastSelectedDifficulty: GameDifficulty.Moderate,
    lastSelectedType: GameType.Default9x9,
    keepScreenOn: true,
    firstLaunch: true,
    firstGame: true,
    showStatsTip: true,
    showStreakTip: true,
    dailyChallengeEntry: null,
    dailyCompletedDates: [],
    lastLocalBackupAt: null
  }
}

export enum AdvancedHintKind {
  WrongValue = 'WrongValue',
  FullHouse = 'FullHouse',
  NakedSingle = 'NakedSingle',
  HiddenSingle = 'HiddenSingle'
}

export interface AdvancedHintData {
  kind: AdvancedHintKind
  targetCell: CellCoord
  targetValue: number
  helpCells: CellCoord[]
  unitKind: 'row' | 'col' | 'box' | 'cell'
  unitIndex: number
}

export const MISTAKE_LIMIT_COUNT: number = 3
export const HINT_PENALTY_SEC: number = 30
export const DEFAULT_CLOUD_SERVER_URL: string = 'https://shudu.aimo.plus'
export const OIDC_CALLBACK_SCHEME: string = 'libresudoku'
export const OIDC_CALLBACK_HOST: string = 'oidc'
export const OIDC_CALLBACK_PATH: string = '/callback'
export const BACKUP_SCHEMA_VERSION: number = 1
export const CLOUD_SCHEMA_VERSION: number = 1
