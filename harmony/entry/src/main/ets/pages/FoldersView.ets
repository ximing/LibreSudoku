import { IconAction } from '../components/Navigation'
import { clearBackHandler, setBackHandler } from '../ui/BackHandler'
import { BoardPreview } from '../components/BoardPreview'
import { CeramicBoard } from '../components/CeramicBoard'
import {
  autoDetectAndParseImportFile,
  boardsToSdm,
  decodeBoardToGrid,
  decodeBoardValues,
  encodeGridToString,
  parseSinglePuzzleString
} from '../core/Codec'
import { formatDurationSec } from '../core/GameEngine'
import { solveCustomPuzzle } from '../core/Generator'
import {
  ALL_FILTER_DIFFICULTIES,
  BoardWithSavedGame,
  CLASSIC_GAME_TYPES,
  Cell,
  Folder,
  GameDifficulty,
  GameType,
  PLAYABLE_DIFFICULTIES,
  getBoardSpec
} from '../core/Types'
import { AdaptiveLayoutPlan } from '../core/Viewport'
import { ResolvedLang, difficultyLabel, gameTypeLabel, t } from '../i18n/Strings'
import { ThemePalette } from '../theme/Palette'
import { BoardPaint, publishBoardPaint, sharedUi } from '../ui/LiveModel'

@Component
export struct FoldersView {
  @Prop lang: ResolvedLang = 'zh'
  @Prop standalone: boolean = false
  @Prop dataVersion: number = 0
  @Prop @Watch('onImportToken') importToken: number = 0

  @StorageProp('uiTick') @Watch('onUiTick') uiTick: number = 0
  @State folders: Folder[] = []
  @State recentFolderGames: BoardWithSavedGame[] = []
  getBoardsInFolder: (folderUid: number) => BoardWithSavedGame[] = () => []
  countBoardsInFolder: (folderUid: number) => number = () => 0
  @State layout: AdaptiveLayoutPlan = sharedUi.layout
  @State palette: ThemePalette = sharedUi.palette

  onBack: () => void = () => {}
  onCreateFolder: (name: string) => Promise<Folder> = async () => ({ uid: 0, name: '', createdAt: 0 })
  onRenameFolder: (uid: number, name: string) => void = () => {}
  onDeleteFolder: (uid: number) => void = () => {}
  onExportFolderSdm: (folderName: string, sdmText: string) => void = () => {}
  onPickImportFile: () => Promise<string | null> = async () => null
  onBatchGenerate: (folderUid: number, type: GameType, diff: GameDifficulty, count: number) => Promise<void> = async () => {}
  onSaveCustomBoard: (initial: string, solved: string, type: GameType, diff: GameDifficulty, folderUid: number, editUid: number) => Promise<void> = async () => {}
  onImportBoards: (boards: string[], diff: GameDifficulty, folderUid: number) => Promise<void> = async () => {}
  onPlayBoard: (uid: number) => void = () => {}
  onDeleteBoards: (uids: number[]) => void = () => {}
  onMoveBoards: (uids: number[], targetFolderUid: number) => void = () => {}
  onNotify: (msg: string) => void = () => {}

  @State private selectedFolderUid: number = -1
  @State private showCreateFolderDialog: boolean = false
  @State private renameFolderUid: number = -1
  @State private folderNameInput: string = ''
  @State private showAddSheet: boolean = false
  @State private showBatchGenDialog: boolean = false
  @State private batchType: GameType = GameType.Default9x9
  @State private batchDiff: GameDifficulty = GameDifficulty.Moderate
  @State private batchCount: number = 5
  @State private batchBusy: boolean = false

  // Multi-select inside folder
  @State private selectionMode: boolean = false
  @State private selectedBoardUids: number[] = []
  @State private showMoveDialog: boolean = false
  @State private confirmDeleteFolderUid: number = -1
  @State private confirmDeleteSelected: boolean = false
  @State private showHelpDialog: boolean = false

  // Custom puzzle editor state
  @State @Watch('onUiTick') private showCreator: boolean = false
  @State private editBoardUid: number = -1
  @State private creatorType: GameType = GameType.Default9x9
  @State private creatorDiff: GameDifficulty = GameDifficulty.Custom
  @State private creatorGrid: Cell[][] = []
  @State private creatorHistory: string[] = []
  @State private creatorHistoryIdx: number = 0
  @State private creatorRow: number = 0
  @State private creatorCol: number = 0
  @State @Watch('onUiTick') private creatorVersion: number = 0
  @State private creatorStringInput: string = ''
  @State private showCreatorStringDialog: boolean = false

  // File import preview state
  @State private showImportPreview: boolean = false
  @State private importBoardsList: string[] = []
  @State private importDiff: GameDifficulty = GameDifficulty.Moderate
  @State private importNewFolderName: string = ''

  @State private batchDone: number = 0
  @State private batchTotal: number = 0
  private consumedImportToken: number = 0

  aboutToDisappear(): void {
    clearBackHandler('folders')
  }

  aboutToAppear(): void {
    setBackHandler('folders', (overlayOnly: boolean): boolean => {
      return this.handleBack(overlayOnly)
    })
    this.onUiTick()
    this.consumeImport()
  }

  private onImportToken(): void {
    this.consumeImport()
  }

  private onUiTick(): void {
    this.syncLive()
    if (this.showCreator) this.publishCreatorPaint()
  }

  private syncLive(): void {
    if (this.uiTick <= 0) return
    this.batchDone = sharedUi.batchDone
    this.batchTotal = sharedUi.batchTotal
    this.folders = sharedUi.folders
    this.recentFolderGames = sharedUi.recentFolderGames
    this.layout = sharedUi.layout
    this.palette = sharedUi.palette
  }

  private consumeImport(): void {
    if (this.importToken <= 0 || this.importToken === this.consumedImportToken) return
    this.consumedImportToken = this.importToken
    const text = sharedUi.importText
    sharedUi.importText = ''
    if (text.length > 0) this.openImportContent(text)
  }

  private activeFolder(): Folder | null {
    if (this.selectedFolderUid > 0) {
      const hit = this.folders.find((f: Folder): boolean => f.uid === this.selectedFolderUid)
      if (hit) return hit
    }
    if (this.layout.useMasterDetail && this.folders.length > 0) {
      return this.folders[0]
    }
    return null
  }

  private openImportContent(content: string): void {
    const parsed = autoDetectAndParseImportFile(content)
    if (parsed.boards.length === 0) {
      this.onNotify(t('未在文件中找到有效的 9×9 数独题目', 'No valid 9×9 puzzles found in file', this.lang))
      return
    }
    this.importBoardsList = parsed.boards
    this.importNewFolderName = parsed.folderName ?? t('导入的题库', 'Imported Puzzles', this.lang)
    this.showImportPreview = true
  }

  private openCreator(existing?: BoardWithSavedGame): void {
    if (existing) {
      this.editBoardUid = existing.board.uid
      this.creatorType = existing.board.type
      this.creatorDiff = existing.board.difficulty
      const spec = getBoardSpec(existing.board.type)
      this.creatorGrid = decodeBoardToGrid(existing.board.initialBoard, existing.board.initialBoard, spec.size)
    } else {
      this.editBoardUid = -1
      this.creatorType = GameType.Default9x9
      this.creatorDiff = GameDifficulty.Custom
      this.creatorGrid = decodeBoardToGrid('0'.repeat(81), '0'.repeat(81), 9)
    }
    this.creatorRow = 0
    this.creatorCol = 0
    this.creatorHistory = [encodeGridToString(this.creatorGrid, '0', false)]
    this.creatorHistoryIdx = 0
    this.creatorVersion++
    this.showCreator = true
  }

  private pushCreatorSnapshot(): void {
    const snap = encodeGridToString(this.creatorGrid, '0', false)
    if (this.creatorHistory[this.creatorHistoryIdx] === snap) return
    const next = this.creatorHistory.slice(0, this.creatorHistoryIdx + 1)
    next.push(snap)
    if (next.length > 120) next.shift()
    this.creatorHistory = next
    this.creatorHistoryIdx = next.length - 1
  }

  private creatorUndo(): void {
    if (this.creatorHistoryIdx <= 0) return
    this.creatorHistoryIdx--
    const spec = getBoardSpec(this.creatorType)
    const snap = this.creatorHistory[this.creatorHistoryIdx]
    this.creatorGrid = decodeBoardToGrid(snap, snap, spec.size)
    this.creatorVersion++
  }

  private creatorRedo(): void {
    if (this.creatorHistoryIdx >= this.creatorHistory.length - 1) return
    this.creatorHistoryIdx++
    const spec = getBoardSpec(this.creatorType)
    const snap = this.creatorHistory[this.creatorHistoryIdx]
    this.creatorGrid = decodeBoardToGrid(snap, snap, spec.size)
    this.creatorVersion++
  }

  private switchCreatorType(nextType: GameType): void {
    if (this.editBoardUid > 0) return
    this.creatorType = nextType
    const spec = getBoardSpec(nextType)
    const empty = '0'.repeat(spec.size * spec.size)
    this.creatorGrid = decodeBoardToGrid(empty, empty, spec.size)
    this.creatorHistory = [empty]
    this.creatorHistoryIdx = 0
    this.creatorRow = 0
    this.creatorCol = 0
    this.creatorVersion++
  }

  private setCreatorDigit(digit: number): void {
    if (this.creatorRow < 0 || this.creatorCol < 0 || this.creatorRow >= this.creatorGrid.length) return
    const rowCells = this.creatorGrid[this.creatorRow]
    if (!rowCells || this.creatorCol >= rowCells.length) return
    const cell = rowCells[this.creatorCol]
    cell.value = cell.value === digit ? 0 : digit
    cell.locked = cell.value !== 0
    this.pushCreatorSnapshot()
    this.creatorVersion++
  }

  private async saveCreatorPuzzle(): Promise<void> {
    const folder = this.activeFolder()
    if (!folder) return
    const spec = getBoardSpec(this.creatorType)
    const boardStr = encodeGridToString(this.creatorGrid, '0', false)
    const values = decodeBoardValues(boardStr, spec.size)
    const res = solveCustomPuzzle(values, this.creatorType)
    if (res.solutionCount === 0) {
      this.onNotify(t('该盘面无解，请检查冲突数字', 'This puzzle has no solution', this.lang))
      return
    }
    if (res.solutionCount > 1) {
      this.onNotify(t('该盘面存在多个解，请补充提示数字以保证唯一解', 'Multiple solutions found; add more clues for uniqueness', this.lang))
      return
    }
    await this.onSaveCustomBoard(boardStr, res.solvedBoard, this.creatorType, this.creatorDiff, folder.uid, this.editBoardUid)
    this.showCreator = false
    this.onNotify(t('自定义题目已保存', 'Custom puzzle saved', this.lang))
  }

  private toggleBoardSelection(uid: number): void {
    if (this.selectedBoardUids.includes(uid)) {
      this.selectedBoardUids = this.selectedBoardUids.filter((x: number): boolean => x !== uid)
    } else {
      this.selectedBoardUids = this.selectedBoardUids.concat([uid])
    }
  }

  @Builder
  private buildFolderListPane() {
    Column({ space: 12 }) {
      if (this.recentFolderGames.length > 0) {
        Text(t('最近题库对局', 'Recent Folder Games', this.lang))
          .fontSize(13)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.palette.onSurfaceMuted)
          .width('100%')

        Scroll() {
          Row({ space: 10 }) {
            ForEach(this.recentFolderGames, (item: BoardWithSavedGame) => {
              Column({ space: 6 }) {
                BoardPreview({
                  boardString: item.savedGame ? item.savedGame.currentBoard : item.board.initialBoard,
                  initialString: item.board.initialBoard,
                  gameType: item.board.type,
                  previewSize: this.layout.topPaneHeight < 430 ? 36 : 72,
                  themeKey: `${this.palette.primary}_${this.palette.isDark}`,
                  palette: this.palette
                })
                Text(difficultyLabel(item.board.difficulty, this.lang))
                  .fontSize(12)
                  .fontWeight(FontWeight.Medium)
                  .fontColor(this.palette.onSurface)
              }
              .padding(8)
              .backgroundColor(this.palette.surfaceCard)
              .borderRadius(12)
              .onClick(() => { this.onPlayBoard(item.board.uid) })
            }, (i: BoardWithSavedGame) => `rfg_${i.board.uid}`)
          }
        }
        .scrollable(ScrollDirection.Horizontal)
        .scrollBar(BarState.Off)
        .width('100%')
      }

      if (this.folders.length === 0) {
        Column({ space: 10 }) {
          SymbolGlyph($r('sys.symbol.folder_fill')).fontSize(52).fontColor([this.palette.primary])
          Text(t('还没有题库文件夹', 'No puzzle folders yet', this.lang))
            .fontSize(15)
            .fontColor(this.palette.onSurfaceMuted)
          Button(t('新建文件夹', 'Create Folder', this.lang))
            .height(42)
            .padding({ left: 20, right: 20 })
            .fontColor(this.palette.onPrimary)
            .backgroundColor(this.palette.primary)
            .borderRadius(999)
            .onClick(() => {
              this.folderNameInput = ''
              this.renameFolderUid = -1
              this.showCreateFolderDialog = true
            })
        }
        .width('100%')
        .layoutWeight(1)
        .justifyContent(FlexAlign.Center)
      } else {
        List({ space: 10 }) {
          ForEach(this.folders, (f: Folder) => {
            ListItem() {
              Row({ space: 4 }) {
                SymbolGlyph($r('sys.symbol.folder_fill')).fontSize(24).fontColor([this.palette.primary])
                Column({ space: 2 }) {
                  Text(f.name)
                    .maxLines(2).textOverflow({ overflow: TextOverflow.Ellipsis }).fontSize(15)
                    .fontWeight(FontWeight.Bold)
                    .fontColor(this.palette.onSurface)
                  Text(t(`${this.countBoardsInFolder(f.uid)} 道题目`, `${this.countBoardsInFolder(f.uid)} puzzles`, this.lang))
                    .fontSize(12)
                    .fontColor(this.palette.onSurfaceMuted)
                }
                .layoutWeight(1)
                .alignItems(HorizontalAlign.Start)

                IconAction({
                  glyph: $r('sys.symbol.square_and_pencil'), label: t('重命名', 'Rename', this.lang),
                  hitSize: 40, tint: this.palette.onSurfaceMuted, onPress: () => {
                    this.renameFolderUid = f.uid
                    this.folderNameInput = f.name
                    this.showCreateFolderDialog = true
                  }
                })
                IconAction({
                  glyph: $r('sys.symbol.doc_text_badge_arrow_up'), label: t('导出 SDM', 'Export SDM', this.lang),
                  hitSize: 40, tint: this.palette.onSurfaceMuted, onPress: () => {
                    const list = this.getBoardsInFolder(f.uid).map((b: BoardWithSavedGame): string => b.board.initialBoard)
                    this.onExportFolderSdm(f.name, boardsToSdm(list))
                  }
                })
                IconAction({
                  glyph: $r('sys.symbol.trash'), label: t('删除文件夹', 'Delete folder', this.lang),
                  hitSize: 40, tint: this.palette.error, onPress: () => { this.confirmDeleteFolderUid = f.uid }
                })
              }
              .width('100%')
              .padding(12)
              .backgroundColor(
                this.activeFolder()?.uid === f.uid && this.layout.useMasterDetail
                  ? this.palette.primaryContainer
                  : this.palette.surfaceCard
              )
              .borderRadius(20)
              .onClick(() => {
                this.selectedFolderUid = f.uid
                this.selectionMode = false
                this.selectedBoardUids = []
              })
            }
          }, (f: Folder) => `fld_${f.uid}_${this.countBoardsInFolder(f.uid)}_${this.dataVersion}`)
        }
        .width('100%')
        .layoutWeight(1)
        .edgeEffect(EdgeEffect.Spring)
      }
    }
    .width('100%')
    .height('100%')
  }

  @Builder
  private buildExploreFolderPane() {
    Column({ space: 10 }) {
      Row({ space: 8 }) {
        Text(this.selectionMode ? String(this.selectedBoardUids.length) : (this.activeFolder()?.name ?? ''))
          .maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).fontSize(16)
          .fontWeight(FontWeight.Bold)
          .fontColor(this.palette.onSurface)
          .layoutWeight(1)

        if (this.selectionMode) {
          Button(t('全选', 'All', this.lang))
            .height(40)
            .fontSize(12)
            .fontColor(this.palette.onSurface)
            .backgroundColor(this.palette.surfaceLow)
            .borderRadius(20)
            .padding({ left: 8, right: 8 })
            .onClick(() => {
              const all = this.getBoardsInFolder(this.activeFolder()?.uid ?? -1).map((b: BoardWithSavedGame): number => b.board.uid)
              this.selectedBoardUids = this.selectedBoardUids.length === all.length ? [] : all
            })
          Button(t('移动', 'Move', this.lang))
            .height(40)
            .fontSize(12)
            .fontColor(this.palette.onPrimaryContainer)
            .backgroundColor(this.palette.primaryContainer)
            .borderRadius(20)
            .padding({ left: 8, right: 8 })
            .enabled(this.selectedBoardUids.length > 0 && this.folders.length > 1)
            .onClick(() => { this.showMoveDialog = true })
          Button(t('删除', 'Delete', this.lang))
            .height(40)
            .fontSize(12)
            .fontColor(this.palette.error)
            .backgroundColor(this.palette.errorContainer)
            .borderRadius(20)
            .padding({ left: 8, right: 8 })
            .enabled(this.selectedBoardUids.length > 0)
            .onClick(() => { this.confirmDeleteSelected = true })
          Button(t('取消', 'Done', this.lang))
            .height(40)
            .fontSize(12)
            .fontColor(this.palette.onSurface)
            .backgroundColor(this.palette.surfaceLow)
            .borderRadius(20)
            .padding({ left: 8, right: 8 })
            .onClick(() => {
              this.selectionMode = false
              this.selectedBoardUids = []
            })
        } else {
          Button(t('多选', 'Select', this.lang))
            .height(40)
            .fontSize(12)
            .fontColor(this.palette.onSurface)
            .backgroundColor(this.palette.surfaceLow)
            .borderRadius(20)
            .padding({ left: 10, right: 10 })
            .onClick(() => { this.selectionMode = true })
          Button(t('+ 添加题目', '+ Add', this.lang))
            .height(40)
            .fontSize(12)
            .fontColor(this.palette.onPrimary)
            .backgroundColor(this.palette.primary)
            .borderRadius(20)
            .padding({ left: 12, right: 12 })
            .onClick(() => { this.showAddSheet = true })
        }
      }
      .width('100%')

      if (this.getBoardsInFolder(this.activeFolder()?.uid ?? -1).length === 0) {
        Column({ space: 10 }) {
          Text(t('此文件夹暂无题目', 'No puzzles in this folder yet', this.lang))
            .fontSize(14)
            .fontColor(this.palette.onSurfaceMuted)
          Button(t('批量生成或新建题目', 'Generate or Create Puzzle', this.lang))
            .height(40)
            .padding({ left: 18, right: 18 })
            .fontColor(this.palette.onPrimary)
            .backgroundColor(this.palette.primary)
            .borderRadius(999)
            .onClick(() => { this.showAddSheet = true })
        }
        .width('100%')
        .layoutWeight(1)
        .justifyContent(FlexAlign.Center)
      } else {
        List({ space: 10 }) {
          ForEach(this.getBoardsInFolder(this.activeFolder()?.uid ?? -1), (item: BoardWithSavedGame) => {
            ListItem() {
              Row({ space: 12 }) {
                if (this.selectionMode) {
                  SymbolGlyph(this.selectedBoardUids.includes(item.board.uid) ?
                    $r('sys.symbol.checkmark_circle_fill') : $r('sys.symbol.circle'))
                    .fontSize(20).fontColor([this.palette.primary])
                }
                BoardPreview({
                  boardString: item.savedGame ? item.savedGame.currentBoard : item.board.initialBoard,
                  initialString: item.board.initialBoard,
                  gameType: item.board.type,
                  previewSize: 64,
                  themeKey: `${this.palette.primary}_${this.palette.isDark}_${this.dataVersion}`,
                  palette: this.palette
                })
                Column({ space: 4 }) {
                  Text(`${gameTypeLabel(item.board.type, this.lang)} · ${difficultyLabel(item.board.difficulty, this.lang)}`)
                    .fontSize(14)
                    .fontWeight(FontWeight.Medium)
                    .fontColor(this.palette.onSurface)
                  Text(
                    item.savedGame
                      ? `${formatDurationSec(item.savedGame.timerSec)}`
                      : t('尚未开始', 'Not started', this.lang)
                  )
                    .fontSize(12)
                    .fontColor(this.palette.onSurfaceMuted)
                  if (!this.selectionMode) {
                    Row({ space: 8 }) {
                    Button(item.savedGame ? t('继续', 'Resume', this.lang) : t('开始', 'Play', this.lang))
                      .height(40)
                      .fontSize(12)
                      .fontColor(this.palette.onPrimary)
                      .backgroundColor(this.palette.primary)
                      .borderRadius(20)
                      .padding({ left: 12, right: 12 })
                      .onClick(() => { this.onPlayBoard(item.board.uid) })

                    if (!item.savedGame) {
                      Button(t('编辑', 'Edit', this.lang))
                        .height(40)
                        .fontSize(12)
                        .fontColor(this.palette.onSurface)
                        .backgroundColor(this.palette.surfaceLow)
                        .borderRadius(20)
                        .padding({ left: 10, right: 10 })
                        .onClick(() => { this.openCreator(item) })
                    }
                    }
                  }
                }
                .layoutWeight(1)
                .alignItems(HorizontalAlign.Start)
              }
              .width('100%')
              .padding(12)
              .backgroundColor(this.palette.surfaceCard)
              .borderRadius(20)
              .border({
                width: this.selectedBoardUids.includes(item.board.uid) ? 1.5 : 1,
                color: this.selectedBoardUids.includes(item.board.uid) ? this.palette.primary : this.palette.outlineSoft
              })
              .onClick(() => {
                if (this.selectionMode) this.toggleBoardSelection(item.board.uid)
                else this.onPlayBoard(item.board.uid)
              })
            }
          }, (item: BoardWithSavedGame) => `fb_${item.board.uid}_${this.selectedBoardUids.length}_${this.dataVersion}`)
        }
        .width('100%')
        .layoutWeight(1)
        .edgeEffect(EdgeEffect.Spring)
      }
    }
    .width('100%')
    .height('100%')
  }

  @Builder
  private buildCreatorModal() {
    Stack({ alignContent: Alignment.Center }) {
      Column().width('100%').height('100%').backgroundColor(this.palette.background)
      Scroll() {
        Column({ space: 12 }) {
          Row({ space: 10 }) {
            IconAction({ label: t('返回', 'Back', this.lang), tint: this.palette.onSurface, onPress: () => { this.showCreator = false } })
            Text(this.editBoardUid > 0 ? t('编辑数独', 'Edit Puzzle', this.lang) : t('自建数独', 'Create Sudoku', this.lang))
              .fontSize(17)
              .fontWeight(FontWeight.Bold)
              .fontColor(this.palette.onSurface)
              .layoutWeight(1)
            Button(t('粘贴串', 'String', this.lang))
              .height(40)
              .fontSize(12)
              .fontColor(this.palette.onSurface)
              .backgroundColor(this.palette.surfaceCard)
              .borderRadius(999)
              .padding({ left: 10, right: 10 })
              .onClick(() => { this.showCreatorStringDialog = true })
            Button(t('保存', 'Save', this.lang))
              .height(40)
              .fontSize(12)
              .fontColor(this.palette.onPrimary)
              .backgroundColor(this.palette.primary)
              .borderRadius(999)
              .padding({ left: 14, right: 14 })
              .onClick(() => { this.saveCreatorPuzzle() })
          }
          .width('100%')

          // Type & Difficulty pills
          Row({ space: 6 }) {
            ForEach(CLASSIC_GAME_TYPES, (gt: GameType) => {
              Text(gameTypeLabel(gt, this.lang))
                .layoutWeight(1)
                .height(40)
                .textAlign(TextAlign.Center)
                .fontSize(12)
                .fontColor(this.creatorType === gt ? this.palette.onPrimary : this.palette.onSurface)
                .backgroundColor(this.creatorType === gt ? this.palette.primary : this.palette.surfaceLow)
                .borderRadius(10)
                .opacity(this.editBoardUid > 0 && this.creatorType !== gt ? 0.4 : 1.0)
                .onClick(() => { this.switchCreatorType(gt) })
            }, (gt: GameType) => `ct_${gt}`)
          }
          .width('100%')

          Row({ space: 6 }) {
            ForEach(ALL_FILTER_DIFFICULTIES, (d: GameDifficulty) => {
              Text(difficultyLabel(d, this.lang))
                .layoutWeight(1)
                .height(40)
                .textAlign(TextAlign.Center)
                .fontSize(12)
                .fontColor(this.creatorDiff === d ? this.palette.onPrimary : this.palette.onSurface)
                .backgroundColor(this.creatorDiff === d ? this.palette.primary : this.palette.surfaceLow)
                .borderRadius(9)
                .onClick(() => { this.creatorDiff = d })
            }, (d: GameDifficulty) => `cd_${d}`)
          }
          .width('100%')

          CeramicBoard({
            slotId: 'folders',
            boardSize: Math.min(this.layout.boardSize, 360),
            gridSize: getBoardSpec(this.creatorType).size,
            sectionHeight: getBoardSpec(this.creatorType).sectionHeight,
            sectionWidth: getBoardSpec(this.creatorType).sectionWidth,
            renderVersion: this.creatorVersion + this.uiTick,
            selectedRow: this.creatorRow,
            selectedCol: this.creatorCol,
            highlightDigit: 0,
            positionLines: true,
            crossHighlight: false,
            highlightIdentical: true,
            showNotes: false,
            paused: false,
            showSolution: false,
            zoomable: getBoardSpec(this.creatorType).size === 12,
            grid: this.creatorGrid,
            solvedValues: [],
            notes: [],
            cages: [],
            palette: this.palette,
            onCellTap: (r: number, c: number) => {
              this.creatorRow = r
              this.creatorCol = c
              this.creatorVersion++
            }
          })

          // Digit entry buttons
          Flex({ wrap: FlexWrap.Wrap, justifyContent: FlexAlign.Center }) {
            ForEach(
              Array.from({ length: getBoardSpec(this.creatorType).size }, (_v: Object, idx: number): number => idx + 1),
              (d: number) => {
                Button(d.toString(13).toUpperCase())
                  .width(46)
                  .height(44)
                  .margin(4)
                  .fontSize(16)
                  .fontWeight(FontWeight.Bold)
                  .fontColor(this.palette.onSurface)
                  .backgroundColor(this.palette.surfaceCard)
                  .borderRadius(10)
                  .onClick(() => { this.setCreatorDigit(d) })
              },
              (d: number) => `cdig_${d}`
            )
            Button(t('擦除', 'Erase', this.lang))
              .width(56)
              .height(44)
              .margin(4)
              .fontSize(16)
              .fontColor(this.palette.error)
              .backgroundColor(this.palette.errorContainer)
              .borderRadius(10)
              .onClick(() => { this.setCreatorDigit(0) })
          }
          .width('100%')

          Row({ space: 10 }) {
            Button(t('撤销', 'Undo', this.lang))
              .layoutWeight(1)
              .height(40)
              .fontSize(13)
              .fontColor(this.palette.onSurface)
              .backgroundColor(this.palette.surfaceCard)
              .borderRadius(10)
              .enabled(this.creatorHistoryIdx > 0)
              .opacity(this.creatorHistoryIdx > 0 ? 1.0 : 0.4)
              .onClick(() => { this.creatorUndo() })
            Button(t('重做', 'Redo', this.lang))
              .layoutWeight(1)
              .height(40)
              .fontSize(13)
              .fontColor(this.palette.onSurface)
              .backgroundColor(this.palette.surfaceCard)
              .borderRadius(10)
              .enabled(this.creatorHistoryIdx < this.creatorHistory.length - 1)
              .opacity(this.creatorHistoryIdx < this.creatorHistory.length - 1 ? 1.0 : 0.4)
              .onClick(() => { this.creatorRedo() })
          }
          .width('100%')
        }
        .width('100%')
        .constraintSize({ maxWidth: 520 })
        .alignItems(HorizontalAlign.Center)
        .padding({ left: this.layout.pagePaddingH, right: this.layout.pagePaddingH, top: 8, bottom: 20 })
      }
      .width('100%')
      .height('100%')

      if (this.showCreatorStringDialog) {
        Stack({ alignContent: Alignment.Center }) {
          Column().width('100%').height('100%').backgroundColor(this.palette.dialogMask).onClick(() => { this.showCreatorStringDialog = false })
          Column({ space: 12 }) {
            Text(t('从字符串导入盘面', 'Set From Puzzle String', this.lang))
              .fontSize(16)
              .fontWeight(FontWeight.Bold)
              .fontColor(this.palette.onSurface)
            TextInput({ placeholder: t('粘贴 36 / 81 / 144 位数字串', 'Paste 36 / 81 / 144-char puzzle', this.lang), text: this.creatorStringInput })
              .fontColor(this.palette.onSurface).placeholderColor(this.palette.onSurfaceMuted).caretColor(this.palette.primary)
              .onChange((val: string) => { this.creatorStringInput = val })
              .backgroundColor(this.palette.surfaceLow)
              .borderRadius(10)
            Row({ space: 10 }) {
              Button(t('取消', 'Cancel', this.lang))
                .layoutWeight(1)
                .backgroundColor(this.palette.surfaceLow)
                .fontColor(this.palette.onSurface)
                .onClick(() => { this.showCreatorStringDialog = false })
              Button(t('填充', 'Apply', this.lang))
                .layoutWeight(1)
                .backgroundColor(this.palette.primary)
                .fontColor(this.palette.onPrimary)
                .onClick(() => {
                  const parsed = parseSinglePuzzleString(this.creatorStringInput, this.editBoardUid > 0 ? this.creatorType : undefined)
                  if (!parsed) {
                    this.onNotify(t('无效的棋盘字符串格式', 'Invalid puzzle string', this.lang))
                    return
                  }
                  this.creatorType = parsed.type
                  const spec = getBoardSpec(parsed.type)
                  this.creatorGrid = decodeBoardToGrid(parsed.board, parsed.board, spec.size)
                  this.creatorRow = 0
                  this.creatorCol = 0
                  this.creatorHistory = [encodeGridToString(this.creatorGrid, '0', false)]
                  this.creatorHistoryIdx = 0
                  this.creatorVersion++
                  this.showCreatorStringDialog = false
                })
            }
            .width('100%')
          }
          .width('86%')
          .constraintSize({ maxWidth: 400 })
          .padding(18)
          .backgroundColor(this.palette.surfaceCard)
          .borderRadius(22)
        }
        .width('100%')
        .height('100%')
      }
    }
    .width('100%')
    .height('100%')
  }

  @Builder
  private buildImportPreviewModal() {
    Stack({ alignContent: Alignment.Center }) {
      Column().width('100%').height('100%').backgroundColor(this.palette.background)
      Column({ space: 12 }) {
        Row({ space: 10 }) {
          IconAction({ label: t('返回', 'Back', this.lang), tint: this.palette.onSurface, onPress: () => { this.showImportPreview = false } })
          Text(t(`导入 ${this.importBoardsList.length} 道题目`, `Import ${this.importBoardsList.length} Puzzles`, this.lang))
            .fontSize(17)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.palette.onSurface)
            .layoutWeight(1)
          Button(t('导入', 'Import', this.lang))
            .height(40)
            .fontColor(this.palette.onPrimary)
            .backgroundColor(this.palette.primary)
            .borderRadius(999)
            .padding({ left: 14, right: 14 })
            .onClick(async () => {
              let targetUid = this.activeFolder()?.uid ?? -1
              if (targetUid <= 0) {
                const created = await this.onCreateFolder(
                  this.importNewFolderName.trim().length > 0 ? this.importNewFolderName : t('导入题库', 'Imported', this.lang)
                )
                targetUid = created.uid
                this.selectedFolderUid = created.uid
              }
              await this.onImportBoards(this.importBoardsList, this.importDiff, targetUid)
              this.showImportPreview = false
            })
        }
        .width('100%')

        if (!this.activeFolder()) {
          TextInput({ placeholder: t('新建文件夹名称', 'New folder name', this.lang), text: this.importNewFolderName })
            .fontColor(this.palette.onSurface).placeholderColor(this.palette.onSurfaceMuted).caretColor(this.palette.primary)
            .onChange((val: string) => { this.importNewFolderName = val })
            .backgroundColor(this.palette.surfaceCard)
            .borderRadius(10)
        }

        Row({ space: 6 }) {
          ForEach(ALL_FILTER_DIFFICULTIES, (d: GameDifficulty) => {
            Text(difficultyLabel(d, this.lang))
              .layoutWeight(1)
              .height(40)
              .textAlign(TextAlign.Center)
              .fontSize(12)
              .fontColor(this.importDiff === d ? this.palette.onPrimary : this.palette.onSurface)
              .backgroundColor(this.importDiff === d ? this.palette.primary : this.palette.surfaceLow)
              .borderRadius(9)
              .onClick(() => { this.importDiff = d })
          }, (d: GameDifficulty) => `impd_${d}`)
        }
        .width('100%')

        Scroll() {
          Flex({ wrap: FlexWrap.Wrap, justifyContent: FlexAlign.Start }) {
            ForEach(this.importBoardsList.slice(0, 60), (b: string, idx: number) => {
              Column({ space: 4 }) {
                BoardPreview({
                  boardString: b,
                  initialString: b,
                  gameType: GameType.Default9x9,
                  previewSize: 92,
                  themeKey: `${this.palette.primary}_${this.palette.isDark}`,
                  palette: this.palette
                })
                Text(`#${idx + 1}`).fontSize(12).fontColor(this.palette.onSurfaceMuted)
              }
              .padding(6)
              .margin(4)
              .backgroundColor(this.palette.surfaceCard)
              .borderRadius(10)
            }, (_b: string, idx: number) => `imp_${idx}`)
          }
          .width('100%')
        }
        .layoutWeight(1)
      }
      .width('100%')
      .height('100%')
      .constraintSize({ maxWidth: this.layout.contentMaxWidth })
      .padding({ left: this.layout.pagePaddingH, right: this.layout.pagePaddingH, top: 8, bottom: 16 })
    }
    .width('100%')
    .height('100%')
  }

  private publishCreatorPaint(): void {
    const paint = new BoardPaint()
    paint.grid = this.creatorGrid
    paint.palette = this.palette
    paint.zoomKey = `folders_${getBoardSpec(this.creatorType).size}`
    publishBoardPaint('folders', paint)
  }

  private handleBack(overlayOnly: boolean): boolean {
    if (this.batchBusy || (overlayOnly && (this.showCreator || this.showImportPreview))) return true
    if (this.showCreatorStringDialog) this.showCreatorStringDialog = false
    else if (this.showCreator) this.showCreator = false
    else if (this.showImportPreview) this.showImportPreview = false
    else if (this.showCreateFolderDialog) this.showCreateFolderDialog = false
    else if (this.showBatchGenDialog) this.showBatchGenDialog = false
    else if (this.showAddSheet) this.showAddSheet = false
    else if (this.showHelpDialog) this.showHelpDialog = false
    else if (this.showMoveDialog) this.showMoveDialog = false
    else if (this.confirmDeleteFolderUid > 0) this.confirmDeleteFolderUid = -1
    else if (this.confirmDeleteSelected) this.confirmDeleteSelected = false
    else if (this.selectionMode) {
      this.selectionMode = false
      this.selectedBoardUids = []
    } else if (!overlayOnly && !this.layout.useMasterDetail && this.selectedFolderUid > 0) {
      this.selectedFolderUid = -1
    } else return false
    return true
  }

  @Builder
  private folderHeader() {
    Row({ space: 4 }) {
      if (this.standalone || (!this.layout.useMasterDetail && this.selectedFolderUid > 0)) {
        IconAction({
          label: t('返回', 'Back', this.lang), tint: this.palette.onSurface,
          onPress: () => { if (!this.handleBack(false)) this.onBack() }
        })
      }
      Text(t('题库', 'Library', this.lang))
        .fontSize(28).minFontSize(17).maxFontSize(28).maxLines(1)
        .fontWeight(FontWeight.Bold).fontColor(this.palette.onSurface).layoutWeight(1)
      IconAction({
        glyph: $r('sys.symbol.questionmark_circle'), label: t('帮助', 'Help', this.lang), tint: this.palette.onSurface,
        onPress: () => { this.showHelpDialog = true }
      })
      IconAction({
        glyph: $r('sys.symbol.square_and_arrow_down'), label: t('导入文件', 'Import', this.lang),
        tint: this.palette.onSurface, onPress: async () => {
          const text = await this.onPickImportFile()
          if (text) this.openImportContent(text)
        }
      })
      IconAction({
        glyph: $r('sys.symbol.plus'), label: t('新建文件夹', 'Create folder', this.lang),
        tint: this.palette.primary, fill: this.palette.primaryContainer,
        onPress: () => {
          this.renameFolderUid = -1
          this.folderNameInput = ''
          this.showCreateFolderDialog = true
        }
      })
    }.width('100%').height(56)
  }

  build() {
    Stack() {
      Column({ space: 10 }) {
        this.folderHeader()

        if (this.layout.useMasterDetail) {
          Row({ space: this.layout.paneGap }) {
            Column() {
              this.buildFolderListPane()
            }
            .width(this.layout.masterWidth)
            .height('100%')

            Column() {
              if (this.activeFolder()) {
                this.buildExploreFolderPane()
              } else {
                Column() {
                  Text(t('选择或新建文件夹', 'Select or create a folder', this.lang))
                    .fontSize(14)
                    .fontColor(this.palette.onSurfaceMuted)
                }
                .width('100%')
                .height('100%')
                .justifyContent(FlexAlign.Center)
              }
            }
            .width(this.layout.detailWidth)
            .height('100%')
          }
          .width('100%')
          .layoutWeight(1)
        } else if (this.selectedFolderUid > 0 && this.activeFolder()) {
          Column() {
            this.buildExploreFolderPane()
          }
          .width('100%')
          .layoutWeight(1)
        } else {
          this.buildFolderListPane()
        }
      }
      .width('100%')
      .height('100%')
      .constraintSize({ maxWidth: this.layout.contentMaxWidth })
      .padding({ left: this.layout.pagePaddingH, right: this.layout.pagePaddingH, top: 6, bottom: 12 })

      // Create / Rename folder dialog
      if (this.showCreateFolderDialog) {
        Stack({ alignContent: Alignment.Center }) {
          Column().width('100%').height('100%').backgroundColor(this.palette.dialogMask).onClick(() => { this.showCreateFolderDialog = false })
          Column({ space: 12 }) {
            Text(this.renameFolderUid > 0 ? t('重命名文件夹', 'Rename Folder', this.lang) : t('新建文件夹', 'Create Folder', this.lang))
              .fontSize(17)
              .fontWeight(FontWeight.Bold)
              .fontColor(this.palette.onSurface)
            TextInput({ placeholder: t('输入文件夹名称', 'Folder name', this.lang), text: this.folderNameInput })
              .fontColor(this.palette.onSurface).placeholderColor(this.palette.onSurfaceMuted).caretColor(this.palette.primary)
              .onChange((val: string) => { this.folderNameInput = val })
              .backgroundColor(this.palette.surfaceLow)
              .borderRadius(10)
            Row({ space: 10 }) {
              Button(t('取消', 'Cancel', this.lang))
                .layoutWeight(1)
                .fontColor(this.palette.onSurface)
                .backgroundColor(this.palette.surfaceLow)
                .onClick(() => { this.showCreateFolderDialog = false })
              Button(t('保存', 'Save', this.lang))
                .layoutWeight(1)
                .fontColor(this.palette.onPrimary)
                .backgroundColor(this.palette.primary)
                .onClick(async () => {
                  const name = this.folderNameInput.trim()
                  if (name.length === 0) return
                  if (this.renameFolderUid > 0) {
                    this.onRenameFolder(this.renameFolderUid, name)
                  } else {
                    const created = await this.onCreateFolder(name)
                    this.selectedFolderUid = created.uid
                  }
                  this.showCreateFolderDialog = false
                })
            }
            .width('100%')
          }
          .width('84%')
          .constraintSize({ maxWidth: 380 })
          .padding(20)
          .backgroundColor(this.palette.surfaceCard)
          .borderRadius(22)
        }
        .width('100%')
        .height('100%')
      }

      // Add to Folder sheet
      if (this.showAddSheet) {
        Stack({ alignContent: Alignment.Bottom }) {
          Column().width('100%').height('100%').backgroundColor(this.palette.dialogMask).onClick(() => { this.showAddSheet = false })
          Column({ space: 8 }) {
            Text(t('向题库添加题目', 'Add to Folder', this.lang))
              .fontSize(17)
              .fontWeight(FontWeight.Bold)
              .fontColor(this.palette.onSurface)
              .width('100%')
            Button(t('批量生成题目 (1–100)', 'Generate Puzzles (1–100)', this.lang))
              .width('100%').height(44).fontColor(this.palette.onSurface).backgroundColor(this.palette.surfaceLow).borderRadius(12)
              .onClick(() => {
                this.showAddSheet = false
                this.showBatchGenDialog = true
              })
            Button(t('手动自建数独', 'Create Custom Sudoku', this.lang))
              .width('100%').height(44).fontColor(this.palette.onSurface).backgroundColor(this.palette.surfaceLow).borderRadius(12)
              .onClick(() => {
                this.showAddSheet = false
                this.openCreator()
              })
            Button(t('从文件导入 (.sdm / .opensudoku / .1gsudoku)', 'Import from File', this.lang))
              .width('100%').height(44).fontColor(this.palette.onSurface).backgroundColor(this.palette.surfaceLow).borderRadius(12)
              .onClick(async () => {
                this.showAddSheet = false
                const text = await this.onPickImportFile()
                if (text) this.openImportContent(text)
              })
          }
          .width('100%')
          .constraintSize({ maxWidth: 500 })
          .padding(20)
          .backgroundColor(this.palette.surfaceCard)
          .borderRadius(24)
        }
        .width('100%')
        .height('100%')
      }

      // Batch Generate Dialog
      if (this.showBatchGenDialog && this.activeFolder()) {
        Stack({ alignContent: Alignment.Center }) {
          Column().width('100%').height('100%').backgroundColor(this.palette.dialogMask).onClick(() => {
            if (!this.batchBusy) this.showBatchGenDialog = false
          })
          Column({ space: 12 }) {
            Text(t(`批量生成 ${this.batchCount} 道题`, `Generate ${this.batchCount} Puzzles`, this.lang))
              .fontSize(17).fontWeight(FontWeight.Bold).fontColor(this.palette.onSurface)

            Slider({ value: this.batchCount, min: 1, max: 100, step: 1 })
              .onChange((val: number) => { this.batchCount = Math.round(val) })
              .selectedColor(this.palette.primary)

            Row({ space: 6 }) {
              ForEach(CLASSIC_GAME_TYPES, (gt: GameType) => {
                Text(gameTypeLabel(gt, this.lang))
                  .layoutWeight(1).height(40).textAlign(TextAlign.Center).fontSize(12)
                  .fontColor(this.batchType === gt ? this.palette.onPrimary : this.palette.onSurface)
                  .backgroundColor(this.batchType === gt ? this.palette.primary : this.palette.surfaceLow)
                  .borderRadius(9)
                  .onClick(() => { this.batchType = gt })
              }, (gt: GameType) => `bg_${gt}`)
            }.width('100%')

            Row({ space: 6 }) {
              ForEach(PLAYABLE_DIFFICULTIES, (d: GameDifficulty) => {
                Text(difficultyLabel(d, this.lang))
                  .layoutWeight(1).height(40).textAlign(TextAlign.Center).fontSize(12)
                  .fontColor(this.batchDiff === d ? this.palette.onPrimary : this.palette.onSurface)
                  .backgroundColor(this.batchDiff === d ? this.palette.primary : this.palette.surfaceLow)
                  .borderRadius(9)
                  .onClick(() => { this.batchDiff = d })
              }, (d: GameDifficulty) => `bd_${d}`)
            }.width('100%')

            Row({ space: 10 }) {
              Button(t('取消', 'Cancel', this.lang))
                .layoutWeight(1).fontColor(this.palette.onSurface).backgroundColor(this.palette.surfaceLow)
                .enabled(!this.batchBusy)
                .onClick(() => { this.showBatchGenDialog = false })
              Button(this.batchBusy
                ? t(`生成中 ${this.batchDone}/${this.batchTotal}`, `Generating ${this.batchDone}/${this.batchTotal}`, this.lang)
                : t('开始生成', 'Generate', this.lang))
                .layoutWeight(1).fontColor(this.palette.onPrimary).backgroundColor(this.palette.primary)
                .enabled(!this.batchBusy)
                .onClick(async () => {
                  const fld = this.activeFolder()
                  if (!fld) return
                  this.batchBusy = true
                  try {
                    await this.onBatchGenerate(fld.uid, this.batchType, this.batchDiff, this.batchCount)
                    this.showBatchGenDialog = false
                  } finally {
                    this.batchBusy = false
                  }
                })
            }.width('100%')
          }
          .width('86%').constraintSize({ maxWidth: 420 }).padding(20)
          .backgroundColor(this.palette.surfaceCard).borderRadius(22)
        }
        .width('100%').height('100%')
      }

      // Move boards dialog
      if (this.showMoveDialog) {
        Stack({ alignContent: Alignment.Center }) {
          Column().width('100%').height('100%').backgroundColor(this.palette.dialogMask).onClick(() => { this.showMoveDialog = false })
          Column({ space: 10 }) {
            Text(t('移动到文件夹', 'Move to Folder', this.lang))
              .fontSize(17).fontWeight(FontWeight.Bold).fontColor(this.palette.onSurface)
            Scroll() {
              Column({ space: 8 }) {
            ForEach(this.folders, (f: Folder) => {
              Button(f.name)
                .width('100%').height(40).fontColor(this.palette.onSurface).backgroundColor(this.palette.surfaceLow).borderRadius(10)
                .onClick(() => {
                  this.onMoveBoards(this.selectedBoardUids, f.uid)
                  this.selectedBoardUids = []
                  this.selectionMode = false
                  this.showMoveDialog = false
                })
            }, (f: Folder) => `mv_${f.uid}`)
              }.width('100%')
            }.width('100%').constraintSize({ maxHeight: '55%' })
          }
          .width('82%').constraintSize({ maxWidth: 360 }).padding(20)
          .backgroundColor(this.palette.surfaceCard).borderRadius(22)
        }
        .width('100%').height('100%')
      }

      if (this.showCreator) {
        this.buildCreatorModal()
      }
      if (this.showImportPreview) {
        this.buildImportPreviewModal()
      }
      if (this.confirmDeleteFolderUid > 0) {
        Stack({ alignContent: Alignment.Center }) {
          Column().width('100%').height('100%').backgroundColor(this.palette.dialogMask).onClick(() => { this.confirmDeleteFolderUid = -1 })
          Column({ space: 12 }) {
            Text(t('确认删除文件夹？', 'Delete this folder?', this.lang))
              .fontSize(17).fontWeight(FontWeight.Bold).fontColor(this.palette.onSurface)
            Text(t('该文件夹下的所有题目及对应进度将被一并删除且不可撤销。', 'All puzzles and saved games inside this folder will be permanently deleted.', this.lang))
              .fontSize(13).fontColor(this.palette.onSurfaceMuted)
            Row({ space: 10 }) {
              Button(t('取消', 'Cancel', this.lang))
                .layoutWeight(1).fontColor(this.palette.onSurface).backgroundColor(this.palette.surfaceLow)
                .onClick(() => { this.confirmDeleteFolderUid = -1 })
              Button(t('删除', 'Delete', this.lang))
                .layoutWeight(1).fontColor(this.palette.onError).backgroundColor(this.palette.error)
                .onClick(() => {
                  const delId = this.confirmDeleteFolderUid
                  this.confirmDeleteFolderUid = -1
                  if (this.selectedFolderUid === delId) this.selectedFolderUid = -1
                  this.onDeleteFolder(delId)
                })
            }.width('100%')
          }
          .width('84%').constraintSize({ maxWidth: 360 }).padding(20)
          .backgroundColor(this.palette.surfaceCard).borderRadius(22)
        }
        .width('100%').height('100%')
      }
      if (this.confirmDeleteSelected) {
        Stack({ alignContent: Alignment.Center }) {
          Column().width('100%').height('100%').backgroundColor(this.palette.dialogMask).onClick(() => { this.confirmDeleteSelected = false })
          Column({ space: 12 }) {
            Text(t(`删除已选 ${this.selectedBoardUids.length} 道题目？`, `Delete ${this.selectedBoardUids.length} selected puzzles?`, this.lang))
              .fontSize(17).fontWeight(FontWeight.Bold).fontColor(this.palette.onSurface)
            Row({ space: 10 }) {
              Button(t('取消', 'Cancel', this.lang))
                .layoutWeight(1).fontColor(this.palette.onSurface).backgroundColor(this.palette.surfaceLow)
                .onClick(() => { this.confirmDeleteSelected = false })
              Button(t('确认删除', 'Delete', this.lang))
                .layoutWeight(1).fontColor(this.palette.onError).backgroundColor(this.palette.error)
                .onClick(() => {
                  this.confirmDeleteSelected = false
                  this.onDeleteBoards(this.selectedBoardUids)
                  this.selectedBoardUids = []
                  this.selectionMode = false
                })
            }.width('100%')
          }
          .width('84%').constraintSize({ maxWidth: 360 }).padding(20)
          .backgroundColor(this.palette.surfaceCard).borderRadius(22)
        }
        .width('100%').height('100%')
      }
      if (this.showHelpDialog) {
        Stack({ alignContent: Alignment.Center }) {
          Column().width('100%').height('100%').backgroundColor(this.palette.dialogMask).onClick(() => { this.showHelpDialog = false })
          Column({ space: 12 }) {
            Text(t('支持的题库文件格式', 'Supported File Formats', this.lang))
              .fontSize(17).fontWeight(FontWeight.Bold).fontColor(this.palette.onSurface)
            Text(t(
              '• .sdm：每行一条 81 位经典 9×9 数独串（支持 0 或 . 表示空格），文件夹导出也采用此格式。\n• .opensudoku：OpenSudoku XML 题库（完整支持 v1–v5 单元流）。\n• .1gsudoku：Sudoku 10\'000 XML 题库格式。',
              '• .sdm: One 81-char 9×9 puzzle per line (0 or . for empty); also used for folder export.\n• .opensudoku: OpenSudoku XML format (v1–v5 cell streams).\n• .1gsudoku: Sudoku 10\'000 XML export format.',
              this.lang
            ))
              .fontSize(13).lineHeight(20).fontColor(this.palette.onSurfaceMuted)
            Button(t('知道了', 'Got it', this.lang))
              .width('100%').height(40).fontColor(this.palette.onPrimary).backgroundColor(this.palette.primary).borderRadius(10)
              .onClick(() => { this.showHelpDialog = false })
          }
          .width('86%').constraintSize({ maxWidth: 400 }).padding(20)
          .backgroundColor(this.palette.surfaceCard).borderRadius(22)
        }
        .width('100%').height('100%')
      }
    }
    .width('100%')
    .height('100%')
  }
}
