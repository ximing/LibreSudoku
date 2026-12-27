import { IconAction } from '../components/Navigation'
import { clearBackHandler, setBackHandler } from '../ui/BackHandler'
import { BoardPreview } from '../components/BoardPreview'
import { CeramicBoard } from '../components/CeramicBoard'
import {
  EMPTY_SEPARATORS,
  decodeBoardToGrid,
  decodeBoardValues,
  decodeCages,
  decodeNotes,
  encodeBoardValues
} from '../core/Codec'
import { boardStringProgressRatio, formatDurationSec } from '../core/GameEngine'
import {
  ALL_FILTER_DIFFICULTIES,
  BoardWithSavedGame,
  GameDifficulty,
  GameType,
  PLAYABLE_GAME_TYPES,
  getBoardSpec,
  isKillerType
} from '../core/Types'
import { AdaptiveLayoutPlan } from '../core/Viewport'
import { ResolvedLang, difficultyLabel, formatTimestamp, gameTypeLabel, t } from '../i18n/Strings'
import { ThemePalette } from '../theme/Palette'
import { BoardPaint, publishBoardPaint, sharedUi } from '../ui/LiveModel'

type SortField = 'lastPlayed' | 'startedAt' | 'timer' | 'uid'
type StateFilter = 'all' | 'completed' | 'inProgress'

@Component
export struct HistoryView {
  @Prop lang: ResolvedLang = 'zh'
  @Prop dateFormat: string = ''
  @Prop initialSelectedUid: number = -1
  @Prop dataVersion: number = 0

  @StorageProp('uiTick') @Watch('refreshHistory') uiTick: number = 0
  items: BoardWithSavedGame[] = []
  @State layout: AdaptiveLayoutPlan = sharedUi.layout
  @State palette: ThemePalette = sharedUi.palette

  onBack: () => void = () => {}
  onContinueGame: (uid: number) => void = () => {}
  onDeleteGame: (uid: number) => void = () => {}
  onCopyString: (text: string) => void = () => {}

  @State @Watch('refreshHistory') private selectedUid: number = -1
  @State private showFilterSheet: boolean = false
  @State @Watch('refreshHistory') private sortAsc: boolean = false
  @State @Watch('refreshHistory') private sortField: SortField = 'lastPlayed'
  @State @Watch('refreshHistory') private stateFilter: StateFilter = 'all'
  @State @Watch('refreshHistory') private selectedDiffs: GameDifficulty[] = []
  @State @Watch('refreshHistory') private selectedTypes: GameType[] = []

  // Detail pane state
  @State @Watch('refreshHistory') private previewTab: number = 0 // 0=Current, 1=Initial
  @State private showExportSheet: boolean = false
  @State private exportInitial: boolean = false
  @State private exportEmptyChar: string = '.'

  @State private visibleItems: BoardWithSavedGame[] = []
  @State private listSelectedUid: number = -1

  aboutToDisappear(): void {
    clearBackHandler('history')
  }

  aboutToAppear(): void {
    setBackHandler('history', (overlayOnly: boolean): boolean => {
      if (this.showFilterSheet) this.showFilterSheet = false
      else if (this.showExportSheet) this.showExportSheet = false
      else if (!overlayOnly && !this.layout.useMasterDetail && this.listSelectedUid > 0) this.selectedUid = -1
      else return false
      return true
    })
    if (this.initialSelectedUid > 0) {
      this.selectedUid = this.initialSelectedUid
    }
    this.refreshHistory()
  }

  private filteredItems(): BoardWithSavedGame[] {
    const out = this.items.filter((item: BoardWithSavedGame): boolean => {
      const sg = item.savedGame
      if (!sg) return false
      if (this.stateFilter === 'completed' && !(sg.completed && !sg.canContinue)) return false
      if (this.stateFilter === 'inProgress' && !sg.canContinue) return false
      if (this.selectedDiffs.length > 0 && !this.selectedDiffs.includes(item.board.difficulty)) return false
      if (this.selectedTypes.length > 0 && !this.selectedTypes.includes(item.board.type)) return false
      return true
    })

    out.sort((a: BoardWithSavedGame, b: BoardWithSavedGame): number => {
      const sa = a.savedGame!
      const sb = b.savedGame!
      let cmp = 0
      if (this.sortField === 'lastPlayed') {
        cmp = (sa.lastPlayed ?? 0) - (sb.lastPlayed ?? 0)
      } else if (this.sortField === 'startedAt') {
        cmp = (sa.startedAt ?? 0) - (sb.startedAt ?? 0)
      } else if (this.sortField === 'timer') {
        cmp = sa.timerSec - sb.timerSec
      } else {
        cmp = a.board.uid - b.board.uid
      }
      return this.sortAsc ? cmp : -cmp
    })
    return out
  }

  private prepareHistory(): void {
    if (this.uiTick > 0) {
      this.items = sharedUi.historyItems
      this.layout = sharedUi.layout
      this.palette = sharedUi.palette
    }
    const visible = this.filteredItems()
    this.visibleItems = visible
    const uid = this.selectedUid
    if (uid > 0 && visible.some((item: BoardWithSavedGame): boolean => item.board.uid === uid)) {
      this.listSelectedUid = uid
    } else {
      this.listSelectedUid = this.layout.useMasterDetail && visible.length > 0 ? visible[0].board.uid : -1
    }
  }

  private selectedItem(): BoardWithSavedGame | null {
    const uid = this.listSelectedUid
    if (uid <= 0) return null
    return this.visibleItems.find((item: BoardWithSavedGame): boolean => item.board.uid === uid) ?? null
  }

  private statusLabel(item: BoardWithSavedGame): string {
    const sg = item.savedGame
    if (!sg) return t('未开始', 'Not started', this.lang)
    if (sg.giveUp) return sg.mistakes >= 3 ? t('已达错误上限', 'Mistake limit reached', this.lang) : t('已放弃', 'Gave up', this.lang)
    if (sg.completed && !sg.canContinue) return t('已完成', 'Completed', this.lang)
    return t('可继续', 'In progress', this.lang)
  }

  private exportStringFor(item: BoardWithSavedGame): string {
    const raw = this.exportInitial ? item.board.initialBoard : (item.savedGame ? item.savedGame.currentBoard : item.board.initialBoard)
    const size = Math.round(Math.sqrt(raw.length))
    const vals = decodeBoardValues(raw, size)
    return encodeBoardValues(vals, this.exportEmptyChar, true)
  }

  private toggleDiff(d: GameDifficulty): void {
    if (this.selectedDiffs.includes(d)) {
      this.selectedDiffs = this.selectedDiffs.filter((x: GameDifficulty): boolean => x !== d)
    } else {
      this.selectedDiffs = this.selectedDiffs.concat([d])
    }
  }

  private toggleType(gt: GameType): void {
    if (this.selectedTypes.includes(gt)) {
      this.selectedTypes = this.selectedTypes.filter((x: GameType): boolean => x !== gt)
    } else {
      this.selectedTypes = this.selectedTypes.concat([gt])
    }
  }

  @Builder
  private buildListPane() {
    if (this.visibleItems.length === 0) {
      Column({ space: 10 }) {
        SymbolGlyph($r('sys.symbol.clock')).fontSize(44).fontColor([this.palette.primary])
        Text(t('暂无符合条件的对局记录', 'No matching game history', this.lang))
          .fontSize(15)
          .fontColor(this.palette.onSurfaceMuted)
      }
      .width('100%')
      .layoutWeight(1)
      .justifyContent(FlexAlign.Center)
    } else {
      List({ space: 10 }) {
        ForEach(this.visibleItems, (item: BoardWithSavedGame) => {
          ListItem() {
            Row({ space: 12 }) {
              BoardPreview({
                boardString: item.savedGame ? item.savedGame.currentBoard : item.board.initialBoard,
                initialString: item.board.initialBoard,
                gameType: item.board.type,
                previewSize: 66,
                themeKey: `${this.palette.primary}_${this.palette.isDark}_${this.dataVersion}`,
                palette: this.palette
              })
              Column({ space: 4 }) {
                Row({ space: 6 }) {
                  Text(`${gameTypeLabel(item.board.type, this.lang)} · ${difficultyLabel(item.board.difficulty, this.lang)}`)
                    .fontSize(14)
                    .fontWeight(FontWeight.Bold)
                    .fontColor(this.palette.onSurface)
                    .layoutWeight(1)
                    .maxLines(1)
                    .textOverflow({ overflow: TextOverflow.Ellipsis })
                  Text(`#${item.board.uid}`)
                    .fontSize(12)
                    .fontColor(this.palette.onSurfaceMuted)
                }
                .width('100%')

                Row({ space: 8 }) {
                  Text(`${formatDurationSec(item.savedGame ? item.savedGame.timerSec : 0)}`)
                    .fontSize(12)
                    .fontColor(this.palette.onSurfaceMuted)
                    .fontFeature('"tnum" 1')
                  Text(this.statusLabel(item))
                    .fontSize(12)
                    .fontWeight(FontWeight.Medium)
                    .fontColor(item.savedGame?.canContinue ? this.palette.onPrimaryContainer : this.palette.onSurfaceMuted)
                    .padding({ left: 7, right: 7, top: 2, bottom: 2 })
                    .backgroundColor(item.savedGame?.canContinue ? this.palette.primaryContainer : this.palette.surfaceLow)
                    .borderRadius(999)
                }

                Text(formatTimestamp(item.savedGame?.startedAt ?? item.savedGame?.lastPlayed ?? null, this.dateFormat, this.lang))
                  .fontSize(12)
                  .fontColor(this.palette.onSurfaceMuted)
              }
              .layoutWeight(1)
              .alignItems(HorizontalAlign.Start)
            }
            .width('100%')
            .padding(12)
            .backgroundColor(
              this.listSelectedUid === item.board.uid && this.layout.useMasterDetail
                ? this.palette.primaryContainer
                : this.palette.surfaceCard
            )
            .borderRadius(20)
            .onClick(() => {
              this.selectedUid = item.board.uid
              this.previewTab = 0
            })
          }
        }, (item: BoardWithSavedGame) => `hist_${item.board.uid}_${item.savedGame?.timerSec ?? 0}`)
      }
      .width('100%')
      .layoutWeight(1)
      .edgeEffect(EdgeEffect.Spring)
    }
  }

  private publishHistoryPaint(item: BoardWithSavedGame): void {
    const spec = getBoardSpec(item.board.type)
    const grid = decodeBoardToGrid(
      this.previewTab === 0 && item.savedGame ? item.savedGame.currentBoard : item.board.initialBoard,
      item.board.initialBoard,
      spec.size
    )
    const paint = new BoardPaint()
    paint.grid = grid
    paint.notes = this.previewTab === 0 && item.savedGame ? decodeNotes(item.savedGame.notes, spec.size) : []
    paint.cages = isKillerType(item.board.type) ? decodeCages(item.board.killerCages) : []
    paint.palette = this.palette
    paint.zoomKey = `history_${item.board.uid}_${spec.size}`
    publishBoardPaint('history', paint)
  }

  private refreshHistory(): void {
    this.prepareHistory()
    const selected = this.selectedItem()
    if (selected) this.publishHistoryPaint(selected)
  }

  @Builder
  private currentDetail() {
    // A change of record also resets the detail scroll position and local board zoom.
    ForEach(this.visibleItems.filter((record: BoardWithSavedGame): boolean => record.board.uid === this.listSelectedUid), (item: BoardWithSavedGame) => {
      this.buildDetailPane(item)
    }, (item: BoardWithSavedGame) => `detail_${item.board.uid}_${this.dataVersion}`)
  }

  @Builder
  private buildDetailPane(item: BoardWithSavedGame) {
    Scroll() {
      Column({ space: 14 }) {
        // Current vs Initial tabs
        Row({ space: 8 }) {
          this.tabChip(t('当前局面', 'Current', this.lang), () => this.previewTab === 0, () => { this.previewTab = 0 })
          this.tabChip(t('初始题目', 'Initial', this.lang), () => this.previewTab === 1, () => { this.previewTab = 1 })
        }
        .width('100%')

        CeramicBoard({
          slotId: 'history',
          boardSize: Math.min(this.layout.detailWidth, 360),
          gridSize: getBoardSpec(item.board.type).size,
          sectionHeight: getBoardSpec(item.board.type).sectionHeight,
          sectionWidth: getBoardSpec(item.board.type).sectionWidth,
          renderVersion: this.previewTab + item.board.uid * 2 + this.uiTick,
          selectedRow: -1,
          selectedCol: -1,
          highlightDigit: 0,
          positionLines: false,
          crossHighlight: false,
          highlightIdentical: false,
          showNotes: this.previewTab === 0,
          paused: false,
          showSolution: false,
          zoomable: false,
          grid: decodeBoardToGrid(
            this.previewTab === 0 && item.savedGame ? item.savedGame.currentBoard : item.board.initialBoard,
            item.board.initialBoard,
            getBoardSpec(item.board.type).size
          ),
          solvedValues: [],
          notes: this.previewTab === 0 && item.savedGame
            ? decodeNotes(item.savedGame.notes, getBoardSpec(item.board.type).size)
            : [],
          cages: isKillerType(item.board.type) ? decodeCages(item.board.killerCages) : [],
          palette: this.palette
        })

        Column({ space: 8 }) {
          this.infoLine(t('棋盘与难度', 'Mode', this.lang), `${gameTypeLabel(item.board.type, this.lang)} · ${difficultyLabel(item.board.difficulty, this.lang)}`)
          this.infoLine(t('状态', 'Status', this.lang), this.statusLabel(item))
          this.infoLine(t('用时', 'Time', this.lang), formatDurationSec(item.savedGame ? item.savedGame.timerSec : 0))
          this.infoLine(
            t('进度', 'Progress', this.lang),
            `${Math.round(boardStringProgressRatio(item.savedGame ? item.savedGame.currentBoard : item.board.initialBoard) * 100)}%`
          )
          this.infoLine(t('开始时间', 'Started', this.lang), formatTimestamp(item.savedGame?.startedAt ?? null, this.dateFormat, this.lang))
        }
        .width('100%')
        .padding(14)
        .backgroundColor(this.palette.surfaceCard)
        .borderRadius(20)

        if (item.savedGame?.canContinue) {
          Button(t('继续对局', 'Continue Game', this.lang))
            .width('100%')
            .height(46)
            .fontColor(this.palette.onPrimary)
            .backgroundColor(this.palette.primary)
            .borderRadius(22)
            .onClick(() => { this.onContinueGame(item.board.uid) })
        }

        Row({ space: 10 }) {
          Button(t('导出字符串', 'Export String', this.lang))
            .layoutWeight(1)
            .height(42)
            .fontColor(this.palette.onSurface)
            .backgroundColor(this.palette.surfaceCard)
            .borderRadius(22)
            .onClick(() => { this.showExportSheet = true })

          Button(t('删除记录', 'Delete', this.lang))
            .layoutWeight(1)
            .height(42)
            .fontColor(this.palette.onErrorContainer)
            .backgroundColor(this.palette.errorContainer)
            .borderRadius(22)
            .onClick(() => {
              this.getUIContext().showAlertDialog({
                title: t('删除这局记录？', 'Delete this game?', this.lang),
                message: t('棋盘和已保存的进度将一并删除。', 'This deletes the puzzle and its saved progress.', this.lang),
                primaryButton: { value: t('取消', 'Cancel', this.lang), action: () => {} },
                secondaryButton: {
                  value: t('删除', 'Delete', this.lang),
                  action: () => {
                    this.selectedUid = -1
                    this.onDeleteGame(item.board.uid)
                  }
                }
              })
            })
        }
        .width('100%')
      }
      .width('100%')
      .alignItems(HorizontalAlign.Center)
      .padding({ bottom: 20 })
    }
    .width('100%')
    .height('100%').align(Alignment.Top)
    .scrollBar(BarState.Off)
  }

  @Builder
  private tabChip(label: string, active: () => boolean, onTap: () => void) {
    Text(label)
      .layoutWeight(1)
      .height(40)
      .textAlign(TextAlign.Center)
      .fontSize(13).maxLines(1).minFontSize(10).maxFontSize(13)
      .fontWeight(FontWeight.Medium)
      .fontColor(active() ? this.palette.onPrimary : this.palette.onSurface)
      .backgroundColor(active() ? this.palette.primary : this.palette.surfaceLow)
      .borderRadius(20)
      .onClick(onTap)
  }

  @Builder
  private infoLine(label: string, value: string) {
    Row() {
      Text(label).fontSize(13).fontColor(this.palette.onSurfaceMuted)
      Blank()
      Text(value).fontSize(13).fontWeight(FontWeight.Medium).fontColor(this.palette.onSurface)
    }
    .width('100%')
  }

  @Builder
  private buildFilterOverlay() {
    Stack({ alignContent: Alignment.Bottom }) {
      Column().width('100%').height('100%').backgroundColor(this.palette.dialogMask).onClick(() => { this.showFilterSheet = false })
      Scroll() {
        Column({ space: 12 }) {
          Row() {
            Text(t('筛选与排序', 'Filter & Sort', this.lang))
              .fontSize(17)
              .fontWeight(FontWeight.Bold)
              .fontColor(this.palette.onSurface)
            Blank()
            Text(t('重置', 'Reset', this.lang)).height(40).constraintSize({ minWidth: 40 })
              .fontSize(13)
              .fontColor(this.palette.primary)
              .onClick(() => {
                this.sortAsc = false
                this.sortField = 'lastPlayed'
                this.stateFilter = 'all'
                this.selectedDiffs = []
                this.selectedTypes = []
              })
          }
          .width('100%')

          Row({ space: 8 }) {
            this.tabChip(t('降序', 'Desc', this.lang), () => !this.sortAsc, () => { this.sortAsc = false })
            this.tabChip(t('升序', 'Asc', this.lang), () => this.sortAsc, () => { this.sortAsc = true })
          }
          .width('100%')

          Row({ space: 6 }) {
            this.tabChip(t('最近玩过', 'Played', this.lang), () => this.sortField === 'lastPlayed', () => { this.sortField = 'lastPlayed' })
            this.tabChip(t('开始时间', 'Started', this.lang), () => this.sortField === 'startedAt', () => { this.sortField = 'startedAt' })
            this.tabChip(t('用时', 'Timer', this.lang), () => this.sortField === 'timer', () => { this.sortField = 'timer' })
            this.tabChip('ID', () => this.sortField === 'uid', () => { this.sortField = 'uid' })
          }
          .width('100%')

          Row({ space: 6 }) {
            this.tabChip(t('全部', 'All', this.lang), () => this.stateFilter === 'all', () => { this.stateFilter = 'all' })
            this.tabChip(t('进行中', 'In Progress', this.lang), () => this.stateFilter === 'inProgress', () => { this.stateFilter = 'inProgress' })
            this.tabChip(t('已完成', 'Completed', this.lang), () => this.stateFilter === 'completed', () => { this.stateFilter = 'completed' })
          }
          .width('100%')

          Text(t('难度', 'Difficulty', this.lang)).fontSize(12).fontColor(this.palette.onSurfaceMuted).width('100%')
          Flex({ wrap: FlexWrap.Wrap }) {
            ForEach(ALL_FILTER_DIFFICULTIES, (d: GameDifficulty) => {
              Text(difficultyLabel(d, this.lang))
                .fontSize(12)
                .fontColor(this.selectedDiffs.includes(d) ? this.palette.onPrimary : this.palette.onSurface)
                .padding({ left: 10, right: 10, top: 6, bottom: 6 }).constraintSize({ minHeight: 40, minWidth: 40 })
                .margin({ right: 6, bottom: 6 })
                .backgroundColor(this.selectedDiffs.includes(d) ? this.palette.primary : this.palette.surfaceLow)
                .borderRadius(999)
                .onClick(() => { this.toggleDiff(d) })
            }, (d: GameDifficulty) => `fd_${d}`)
          }
          .width('100%')

          Text(t('棋盘类型', 'Board Type', this.lang)).fontSize(12).fontColor(this.palette.onSurfaceMuted).width('100%')
          Flex({ wrap: FlexWrap.Wrap }) {
            ForEach(PLAYABLE_GAME_TYPES, (gt: GameType) => {
              Text(gameTypeLabel(gt, this.lang))
                .fontSize(12)
                .fontColor(this.selectedTypes.includes(gt) ? this.palette.onPrimary : this.palette.onSurface)
                .padding({ left: 10, right: 10, top: 6, bottom: 6 }).constraintSize({ minHeight: 40, minWidth: 40 })
                .margin({ right: 6, bottom: 6 })
                .backgroundColor(this.selectedTypes.includes(gt) ? this.palette.primary : this.palette.surfaceLow)
                .borderRadius(999)
                .onClick(() => { this.toggleType(gt) })
            }, (gt: GameType) => `ft_${gt}`)
          }
          .width('100%')

          Button(t('应用筛选', 'Apply', this.lang))
            .width('100%')
            .height(42)
            .fontColor(this.palette.onPrimary)
            .backgroundColor(this.palette.primary)
            .borderRadius(22)
            .onClick(() => { this.showFilterSheet = false })
        }
        .width('100%')
        .padding(20)
      }
      .width('100%')
      .constraintSize({ maxWidth: 540, maxHeight: '75%' })
      .backgroundColor(this.palette.surfaceCard)
      .borderRadius(24)
    }
    .width('100%')
    .height('100%')
  }

  @Builder
  private buildExportOverlay(item: BoardWithSavedGame) {
    Stack({ alignContent: Alignment.Bottom }) {
      Column().width('100%').height('100%').backgroundColor(this.palette.dialogMask).onClick(() => { this.showExportSheet = false })
      Column({ space: 12 }) {
        Text(t('导出棋盘字符串', 'Export Board String', this.lang))
          .fontSize(17)
          .fontWeight(FontWeight.Bold)
          .fontColor(this.palette.onSurface)
          .width('100%')

        Row({ space: 8 }) {
          this.tabChip(t('当前局面', 'Current', this.lang), () => !this.exportInitial, () => { this.exportInitial = false })
          this.tabChip(t('初始题目', 'Initial', this.lang), () => this.exportInitial, () => { this.exportInitial = true })
        }
        .width('100%')

        Row({ space: 8 }) {
          Text(t('空格占位符', 'Empty char', this.lang)).fontSize(13).fontColor(this.palette.onSurfaceMuted)
          Blank()
          ForEach(EMPTY_SEPARATORS, (ch: string) => {
            Text(ch)
              .width(40)
              .height(40)
              .textAlign(TextAlign.Center)
              .fontWeight(FontWeight.Bold)
              .fontColor(this.exportEmptyChar === ch ? this.palette.onPrimary : this.palette.onSurface)
              .backgroundColor(this.exportEmptyChar === ch ? this.palette.primary : this.palette.surfaceLow)
              .borderRadius(20)
              .onClick(() => { this.exportEmptyChar = ch })
          }, (ch: string) => `sep_${ch}`)
        }
        .width('100%')

        Text(this.exportStringFor(item))
          .width('100%')
          .padding(12)
          .fontSize(12)
          .fontColor(this.palette.onSurface)
          .backgroundColor(this.palette.surfaceLow)
          .borderRadius(10)

        Button(t('复制到剪贴板', 'Copy to Clipboard', this.lang))
          .width('100%')
          .height(44)
          .fontColor(this.palette.onPrimary)
          .backgroundColor(this.palette.primary)
          .borderRadius(12)
          .onClick(() => {
            this.onCopyString(this.exportStringFor(item))
            this.showExportSheet = false
          })
      }
      .width('100%')
      .constraintSize({ maxWidth: 540 })
      .padding(20)
      .backgroundColor(this.palette.surfaceCard)
      .borderRadius(24)
    }
    .width('100%')
    .height('100%')
  }

  build() {
    Stack() {
      Column({ space: 10 }) {
        // Top header
        Row({ space: 10 }) {
          IconAction({
            label: t('返回', 'Back', this.lang), tint: this.palette.onSurface,
            onPress: () => {
              if (!this.layout.useMasterDetail && this.listSelectedUid > 0) this.selectedUid = -1
              else this.onBack()
            }
          })

          Text(
            !this.layout.useMasterDetail && this.listSelectedUid > 0
              ? t('对局详情', 'Saved Game', this.lang)
              : t('对局历史', 'Games History', this.lang)
          )
            .fontSize(22).maxLines(1)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.palette.onSurface)
            .layoutWeight(1)

          if (this.layout.useMasterDetail || this.listSelectedUid <= 0) {
            Button(t('筛选', 'Filter', this.lang))
              .height(40)
              .fontSize(13)
              .fontColor(this.palette.onPrimaryContainer)
              .backgroundColor(this.palette.primaryContainer)
              .borderRadius(999)
              .padding({ left: 14, right: 14 })
              .onClick(() => { this.showFilterSheet = true })
          }
        }
        .width('100%')

        if (this.layout.useMasterDetail) {
          Row({ space: this.layout.paneGap }) {
            Column() {
              this.buildListPane()
            }
            .width(this.layout.masterWidth)
            .height('100%')

            Column() {
              if (this.selectedItem()) {
                this.currentDetail()
              } else {
                Column() {
                  Text(t('选择一局查看详情', 'Select a game to inspect', this.lang))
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
        } else if (this.selectedItem()) {
          Column() {
            this.currentDetail()
          }
          .width('100%')
          .layoutWeight(1)
        } else {
          this.buildListPane()
        }
      }
      .width('100%')
      .height('100%')
      .constraintSize({ maxWidth: this.layout.contentMaxWidth })
      .padding({ left: this.layout.pagePaddingH, right: this.layout.pagePaddingH, top: 6, bottom: 12 })

      if (this.showFilterSheet) {
        this.buildFilterOverlay()
      }
      if (this.showExportSheet && this.selectedItem()) {
        this.buildExportOverlay(this.selectedItem()!)
      }
    }
    .width('100%')
    .height('100%')
  }
}
