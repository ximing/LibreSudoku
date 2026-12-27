import { IconAction } from '../components/Navigation'
import { clearBackHandler, setBackHandler } from '../ui/BackHandler'
import { ComputedStats, computeStatistics, formatDurationSec } from '../core/GameEngine'
import {
  ALL_FILTER_DIFFICULTIES,
  GameDifficulty,
  GameType,
  PLAYABLE_GAME_TYPES,
  RecordEntry,
  SavedGame,
  SudokuBoard
} from '../core/Types'
import { AdaptiveLayoutPlan } from '../core/Viewport'
import { ResolvedLang, difficultyLabel, formatTimestamp, gameTypeLabel, t } from '../i18n/Strings'
import { ThemePalette } from '../theme/Palette'
import { sharedUi } from '../ui/LiveModel'

@Component
export struct StatisticsView {
  @Prop lang: ResolvedLang = 'zh'
  @Prop dateFormat: string = ''
  @Prop showStatsTip: boolean = true
  @Prop showStreakTip: boolean = true
  @Prop dataVersion: number = 0

  @StorageProp('uiTick') @Watch('syncLive') uiTick: number = 0
  @State boards: SudokuBoard[] = []
  @State savedGames: SavedGame[] = []
  @State records: RecordEntry[] = []
  @State layout: AdaptiveLayoutPlan = sharedUi.layout
  @State palette: ThemePalette = sharedUi.palette

  onBack: () => void = () => {}
  onOpenHistory: () => void = () => {}
  onOpenSavedGame: (uid: number) => void = () => {}
  onDeleteRecord: (uid: number) => void = () => {}
  onDismissStatsTip: () => void = () => {}
  onDismissStreakTip: () => void = () => {}

  @State private summary: ComputedStats = computeStatistics([], [], [], GameType.Unspecified, GameDifficulty.Unspecified)
  @State @Watch('refreshStats') private filterType: GameType = GameType.Unspecified
  @State @Watch('refreshStats') private filterDifficulty: GameDifficulty = GameDifficulty.Unspecified
  @State private pendingDeleteUid: number = -1

  private syncLive(): void {
    if (this.uiTick <= 0) return
    this.boards = sharedUi.boards
    this.savedGames = sharedUi.savedGames
    this.records = sharedUi.records
    this.layout = sharedUi.layout
    this.palette = sharedUi.palette
    this.refreshStats()
  }

  aboutToDisappear(): void {
    clearBackHandler('statistics')
  }

  aboutToAppear(): void {
    setBackHandler('statistics', (overlayOnly: boolean): boolean => {
      if (this.pendingDeleteUid < 0) return false
      this.pendingDeleteUid = -1
      return true
    })
    this.syncLive()
  }

  private refreshStats(): void {
    this.summary = computeStatistics(this.boards, this.savedGames, this.records, this.filterType, this.filterDifficulty)
  }

  private allTypeChoices(): GameType[] {
    return [GameType.Unspecified].concat(PLAYABLE_GAME_TYPES)
  }

  private allDiffChoices(): GameDifficulty[] {
    return [GameDifficulty.Unspecified].concat(ALL_FILTER_DIFFICULTIES)
  }

  @Builder
  private metricCard(title: string, value: () => string, accent: boolean) {
    Column({ space: 4 }) {
      Text(value())
        .fontSize(22).minFontSize(13).maxFontSize(22).maxLines(1)
        .fontWeight(FontWeight.Bold)
        .fontColor(accent ? this.palette.primary : this.palette.onSurface)
        .fontFeature('"tnum" 1')
      Text(title)
        .fontSize(12)
        .fontColor(this.palette.onSurfaceMuted)
    }
    .layoutWeight(1)
    .padding({ top: 18, bottom: 18, left: 6, right: 6 })
    .backgroundColor(this.palette.surfaceCard)
    .borderRadius(20)
    .alignItems(HorizontalAlign.Center)
  }

  @Builder
  private buildSummaryCards() {
    Column({ space: 10 }) {
      Row({ space: 10 }) {
        this.metricCard(
          t('最快纪录', 'Best Time', this.lang),
          () => this.summary.bestTimeSec !== null ? formatDurationSec(this.summary.bestTimeSec) : '—',
          true
        )
        this.metricCard(
          t('平均用时', 'Average Time', this.lang),
          () => this.summary.averageTimeSec !== null ? formatDurationSec(this.summary.averageTimeSec) : '—',
          false
        )
      }
      .width('100%')

      if (this.filterDifficulty === GameDifficulty.Unspecified) {
        Row({ space: 10 }) {
          this.metricCard(t('已开局', 'Started', this.lang), () => `${this.summary.gamesStarted}`, false)
          this.metricCard(t('已完成', 'Completed', this.lang), () => `${this.summary.gamesCompleted}`, true)
          this.metricCard(t('胜率', 'Win Rate', this.lang), () => `${this.summary.winRatePercent}%`, false)
        }
        .width('100%')

        Row({ space: 10 }) {
          this.metricCard(t('当前连胜', 'Current Streak', this.lang), () => `${this.summary.currentStreak}`, true)
          this.metricCard(t('最佳连胜', 'Best Streak', this.lang), () => `${this.summary.bestStreak}`, false)
        }
        .width('100%')
      }

      if (this.showStatsTip) {
        Row({ space: 10 }) {
          Text(t('按棋盘和难度筛选成绩。轻触通关纪录可回顾棋局。', 'Filter by board and difficulty. Tap a record to review the puzzle.', this.lang))
            .fontSize(12)
            .lineHeight(18)
            .fontColor(this.palette.onSecondaryContainer)
            .layoutWeight(1)
          IconAction({ glyph: $r('sys.symbol.xmark'), label: t('关闭', 'Dismiss', this.lang),
            tint: this.palette.onSurfaceMuted, hitSize: 40, onPress: () => { this.onDismissStatsTip() } })
        }
        .width('100%')
        .padding(12)
        .backgroundColor(this.palette.secondaryContainer)
        .borderRadius(12)
      }

      if (this.showStreakTip && this.filterDifficulty === GameDifficulty.Unspecified) {
        Row({ space: 10 }) {
          Text(t('放弃对局或未完成就开新局会重置连胜，但旧局仍保留在历史中可随时续玩。', 'Giving up or starting a new game before finishing resets your win streak.', this.lang))
            .fontSize(12)
            .lineHeight(18)
            .fontColor(this.palette.onPrimaryContainer)
            .layoutWeight(1)
          IconAction({ glyph: $r('sys.symbol.xmark'), label: t('关闭', 'Dismiss', this.lang),
            tint: this.palette.onSurfaceMuted, hitSize: 40, onPress: () => { this.onDismissStreakTip() } })
        }
        .width('100%')
        .padding(12)
        .backgroundColor(this.palette.primaryContainer)
        .borderRadius(12)
      }
    }
    .width('100%')
  }

  @Builder
  private buildTopRecords() {
    Column({ space: 8 }) {
      Text(t('最快通关 Top 5', 'Top 5 Fastest Records', this.lang))
        .fontSize(15)
        .fontWeight(FontWeight.Bold)
        .fontColor(this.palette.onSurface)
        .width('100%')

      if (this.summary.topRecords.length === 0) {
        Column() {
          Text(t('暂无通关纪录', 'No completed records yet', this.lang))
            .fontSize(14)
            .fontColor(this.palette.onSurfaceMuted)
        }
        .width('100%')
        .padding(24)
        .backgroundColor(this.palette.surfaceCard)
        .borderRadius(20)

      } else {
        ForEach(this.summary.topRecords, (rec: RecordEntry, idx: number) => {
          Row({ space: 12 }) {
            Text(`#${idx + 1}`)
              .width(40)
              .fontSize(14)
              .fontWeight(FontWeight.Bold)
              .fontColor(idx === 0 ? this.palette.gold : this.palette.primary)
            Column({ space: 2 }) {
              Text(`${gameTypeLabel(rec.type, this.lang)} · ${difficultyLabel(rec.difficulty, this.lang)}`)
                .fontSize(14)
                .fontWeight(FontWeight.Medium)
                .fontColor(this.palette.onSurface)
              Text(formatTimestamp(rec.date, this.dateFormat, this.lang))
                .fontSize(12)
                .fontColor(this.palette.onSurfaceMuted)
            }
            .layoutWeight(1)
            .alignItems(HorizontalAlign.Start)

            Text(formatDurationSec(rec.timeSec))
              .fontSize(15)
              .fontWeight(FontWeight.Bold)
              .fontColor(this.palette.onSurface)
              .fontFeature('"tnum" 1')

            IconAction({ glyph: $r('sys.symbol.trash'), label: t('删除纪录', 'Delete record', this.lang),
              tint: this.palette.onSurfaceMuted, hitSize: 40, onPress: () => { this.pendingDeleteUid = rec.boardUid } })
          }
          .width('100%')
          .padding(12)
          .backgroundColor(this.palette.surfaceCard)
          .borderRadius(20)
          .onClick(() => { this.onOpenSavedGame(rec.boardUid) })
        }, (r: RecordEntry, i: number) => `rec_${r.boardUid}_${i}_${this.dataVersion}`)
      }
    }
    .width('100%')
  }

  build() {
    Stack() {
      Column({ space: 10 }) {
      Row({ space: 10 }) {
        Text(t('统计', 'Statistics', this.lang))
          .height(56).fontSize(28)
          .fontWeight(FontWeight.Bold)
          .fontColor(this.palette.onSurface)
          .layoutWeight(1)

        Button(t('历史', 'History', this.lang))
          .height(40)
          .fontSize(13)
          .fontColor(this.palette.onPrimaryContainer)
          .backgroundColor(this.palette.primaryContainer)
          .borderRadius(999)
          .padding({ left: 14, right: 14 })
          .onClick(() => { this.onOpenHistory() })
      }
      .width('100%')

      // Filter chips
      Scroll() {
        Row({ space: 6 }) {
          ForEach(this.allTypeChoices(), (gt: GameType) => {
            Text(gameTypeLabel(gt, this.lang))
              .fontSize(12)
              .fontWeight(FontWeight.Medium)
              .fontColor(this.filterType === gt ? this.palette.onPrimary : this.palette.onSurface)
              .padding({ left: 12, right: 12, top: 6, bottom: 6 }).constraintSize({ minHeight: 40, minWidth: 40 })
              .backgroundColor(this.filterType === gt ? this.palette.primary : this.palette.surfaceCard)
              .borderRadius(999)
              .border({ width: 1, color: this.filterType === gt ? this.palette.primary : this.palette.outlineSoft })
              .onClick(() => { this.filterType = gt })
          }, (gt: GameType) => `st_${gt}`)
        }
      }
      .scrollable(ScrollDirection.Horizontal).align(Alignment.Start)
      .scrollBar(BarState.Off)
      .width('100%')

      Scroll() {
        Row({ space: 6 }) {
          ForEach(this.allDiffChoices(), (d: GameDifficulty) => {
            Text(difficultyLabel(d, this.lang))
              .fontSize(12)
              .fontWeight(FontWeight.Medium)
              .fontColor(this.filterDifficulty === d ? this.palette.onPrimary : this.palette.onSurface)
              .padding({ left: 12, right: 12, top: 6, bottom: 6 }).constraintSize({ minHeight: 40, minWidth: 40 })
              .backgroundColor(this.filterDifficulty === d ? this.palette.primary : this.palette.surfaceCard)
              .borderRadius(999)
              .border({ width: 1, color: this.filterDifficulty === d ? this.palette.primary : this.palette.outlineSoft })
              .onClick(() => { this.filterDifficulty = d })
          }, (d: GameDifficulty) => `sd_${d}`)
        }
      }
      .scrollable(ScrollDirection.Horizontal).align(Alignment.Start)
      .scrollBar(BarState.Off)
      .width('100%')

      Scroll() {
        Column({ space: 14 }) {
          if (this.layout.useTwoColumnLobby) {
            Row({ space: this.layout.paneGap }) {
              Column() {
                this.buildSummaryCards()
              }
              .width(this.layout.masterWidth)
              Column() {
                this.buildTopRecords()
              }
              .width(this.layout.detailWidth)
            }
            .width('100%')
            .alignItems(VerticalAlign.Top)
          } else {
            this.buildSummaryCards()
            this.buildTopRecords()
          }
        }
        .width('100%')
        .padding({ bottom: 20 })
      }
      .width('100%')
      .layoutWeight(1)
      .align(Alignment.Top)
      .scrollBar(BarState.Off)
      .edgeEffect(EdgeEffect.Spring)
    }
    .width('100%')
    .height('100%')
    .constraintSize({ maxWidth: this.layout.contentMaxWidth })
    .padding({ left: this.layout.pagePaddingH, right: this.layout.pagePaddingH, top: 6, bottom: 12 })

      if (this.pendingDeleteUid > 0) {
        Stack({ alignContent: Alignment.Center }) {
          Column().width('100%').height('100%').backgroundColor(this.palette.dialogMask).onClick(() => { this.pendingDeleteUid = -1 })
          Column({ space: 12 }) {
            Text(t('删除这条最快纪录？', 'Delete this record?', this.lang))
              .fontSize(17).fontWeight(FontWeight.Bold).fontColor(this.palette.onSurface)
            Row({ space: 10 }) {
              Button(t('取消', 'Cancel', this.lang))
                .layoutWeight(1).fontColor(this.palette.onSurface).backgroundColor(this.palette.surfaceLow)
                .onClick(() => { this.pendingDeleteUid = -1 })
              Button(t('删除', 'Delete', this.lang))
                .layoutWeight(1).fontColor(this.palette.onError).backgroundColor(this.palette.error)
                .onClick(() => {
                  const uid = this.pendingDeleteUid
                  this.pendingDeleteUid = -1
                  this.onDeleteRecord(uid)
                })
            }.width('100%')
          }
          .width('82%').constraintSize({ maxWidth: 360 }).padding(20)
          .backgroundColor(this.palette.surfaceCard).borderRadius(22)
        }
        .width('100%').height('100%')
      }
    }
    .width('100%')
    .height('100%')
  }
}
