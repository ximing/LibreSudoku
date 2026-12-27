import { CeramicBoard } from '../components/CeramicBoard'
import { decodeBoardToGrid, decodeCages, decodeNotes } from '../core/Codec'
import { puzzleSample } from '../ui/PuzzleSample'
import { IconAction } from '../components/Navigation'
import { BoardPreview } from '../components/BoardPreview'
import { boardStringProgressRatio, formatDurationSec } from '../core/GameEngine'
import { dailyDifficultyForDate } from '../core/Generator'
import { todayIsoDate } from '../core/Random'
import {
  BoardWithSavedGame, GameDifficulty, GameType, PLAYABLE_DIFFICULTIES, getBoardSpec, isKillerType
} from '../core/Types'
import { AdaptiveLayoutPlan } from '../core/Viewport'
import { ResolvedLang, difficultyLabel, gameTypeLabel, t } from '../i18n/Strings'
import { AVATAR_PALETTE, ThemePalette } from '../theme/Palette'
import { BoardPaint, publishBoardPaint, sharedUi } from '../ui/LiveModel'

@Component
export struct HomeView {
  @Prop lang: ResolvedLang = 'zh'
  @Prop completedCount: number = 0
  @Prop currentStreak: number = 0
  @Prop dailyStreak: number = 0
  @Prop dailyCompleted: boolean = false
  @Prop dailyInProgressPct: number = -1
  @Prop dailyGaveUp: boolean = false
  @State selectedDifficulty: GameDifficulty = GameDifficulty.Moderate
  @State selectedType: GameType = GameType.Default9x9
  @Prop isSignedIn: boolean = false
  @Prop userDisplayName: string = ''
  @Prop userAvatarSeed: number = 0
  @Prop pendingScoreCount: number = 0
  @Prop generating: boolean = false
  @State private sampleRow: number = -1
  @State private sampleCol: number = -1
  @State private sampleVersion: number = 0
  @Prop revision: number = 0
  @StorageProp('uiTick') @Watch('syncLive') uiTick: number = 0
  @State activeGame: BoardWithSavedGame | null = null
  @State recentGames: BoardWithSavedGame[] = []
  @State layout: AdaptiveLayoutPlan = sharedUi.layout
  @State palette: ThemePalette = sharedUi.palette

  onSelectMode: (type: GameType, diff: GameDifficulty) => void = () => {}
  onStartNewGame: (type: GameType, diff: GameDifficulty) => void = () => {}
  onContinueGame: (uid: number) => void = () => {}
  onOpenDaily: () => void = () => {}
  onOpenDailyLeaderboard: () => void = () => {}
  onOpenStatistics: () => void = () => {}
  onOpenLeaderboard: () => void = () => {}
  onOpenHistory: () => void = () => {}
  onOpenSettings: () => void = () => {}
  onOpenAccount: () => void = () => {}

  private syncLive(): void {
    if (this.uiTick <= 0) return
    this.activeGame = sharedUi.activeGame
    this.recentGames = sharedUi.recentGames
    this.layout = sharedUi.layout
    this.palette = sharedUi.palette
    this.refreshSample()
  }

  aboutToAppear(): void {
    this.syncLive()
  }

  private choose(killer: boolean, size: number, diff: GameDifficulty): void {
    if (killer) {
      this.selectedType = size === 6 ? GameType.Killer6x6 : (size === 12 ? GameType.Killer12x12 : GameType.Killer9x9)
    } else {
      this.selectedType = size === 6 ? GameType.Default6x6 : (size === 12 ? GameType.Default12x12 : GameType.Default9x9)
    }
    this.selectedDifficulty = diff
    this.sampleRow = -1
    this.sampleCol = -1
    this.refreshSample()
    this.onSelectMode(this.selectedType, diff)
  }

  private startGame(): void {
    if (this.generating) return
    if (!this.activeGame) {
      this.onStartNewGame(this.selectedType, this.selectedDifficulty)
      return
    }
    this.getUIContext().showAlertDialog({
      title: t('开始新局？', 'Start a new game?', this.lang),
      message: t('当前对局会保留在历史记录中，随时可以继续。开始新局会重置连胜。', 'You can resume this puzzle in History. Starting a new one resets your win streak.', this.lang),
      primaryButton: {
        value: t('取消', 'Cancel', this.lang),
        action: () => {}
      },
      secondaryButton: {
        value: t('开始新局', 'New game', this.lang),
        action: () => { this.onStartNewGame(this.selectedType, this.selectedDifficulty) }
      }
    })
  }

  @Builder
  private header() {
    Row({ space: 4 }) {
      Text('LibreSudoku')
        .fontSize(28).minFontSize(18).maxFontSize(28).maxLines(1)
        .fontWeight(FontWeight.Bold).fontColor(this.palette.onSurface).layoutWeight(1)
      IconAction({
        glyph: $r('sys.symbol.arrow_counterclockwise_clock'), label: t('对局历史', 'History', this.lang),
        tint: this.palette.onSurface, onPress: () => { this.onOpenHistory() }
      })
      IconAction({
        glyph: $r('sys.symbol.gearshape'), label: t('设置', 'Settings', this.lang),
        tint: this.palette.onSurface, onPress: () => { this.onOpenSettings() }
      })
      Stack({ alignContent: Alignment.BottomEnd }) {
        if (this.isSignedIn && this.userDisplayName.trim().length > 0) {
          Text(this.userDisplayName.trim().charAt(0).toUpperCase())
            .width(36).height(36).borderRadius(18).textAlign(TextAlign.Center)
            .fontSize(17).fontWeight(FontWeight.Medium).fontColor(Color.White)
            .backgroundColor(AVATAR_PALETTE[Math.abs(this.userAvatarSeed) % AVATAR_PALETTE.length])
        } else {
          Row() {
            SymbolGlyph($r('sys.symbol.person')).fontSize(21).fontColor([this.palette.primary])
          }
          .width(36).height(36).justifyContent(FlexAlign.Center)
          .backgroundColor(this.palette.primaryContainer).borderRadius(18)
        }
        if (this.isSignedIn) {
          Row().width(10).height(10).borderRadius(5).backgroundColor(this.pendingScoreCount > 0 ? this.palette.gold : '#32AE78')
            .border({ width: 1.5, color: this.palette.background })
        }
      }
      .width(44).height(44).padding(4).accessibilityGroup(true)
      .accessibilityText(t('账号与云同步', 'Account and sync', this.lang))
      .onClick(() => { this.onOpenAccount() })
    }.width('100%').height(56)
  }

  private dateLabel(): string {
    const iso = todayIsoDate()
    const month = Number(iso.slice(5, 7))
    const day = Number(iso.slice(8, 10))
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    return t(`${month}月${day}日`, `${months[month - 1]} ${day}`, this.lang)
  }

  private dailyLabel(): string {
    if (this.dailyCompleted) return t('查看今日榜单', 'Daily ranks', this.lang)
    if (this.dailyGaveUp) return t('重新挑战', 'Try again', this.lang)
    if (this.dailyInProgressPct >= 0) return t(`继续 · ${this.dailyInProgressPct}%`, `Resume · ${this.dailyInProgressPct}%`, this.lang)
    return t('开始挑战', 'Play daily', this.lang)
  }

  private dailyWidth(): number {
    return this.showSample() ? this.layout.detailWidth : this.layout.masterWidth
  }

  private tileSide(): number {
    return Math.min(this.layout.compactHud ? 34 : 40,
      Math.max(22, Math.floor((this.dailyWidth() - (this.lang === 'zh' ? 166 : 188)) / 3.6)))
  }

  // A single tilted box from the grid. The highlighted square echoes the active cell.
  @Builder
  private dailyArt() {
    Column({ space: 4 }) {
      ForEach([' 27', '4  ', '  9'], (row: string) => {
        Row({ space: 4 }) {
          ForEach([0, 1, 2], (idx: number) => {
            Text(row.charAt(idx))
              .width(this.tileSide()).height(this.tileSide())
              .borderRadius(this.tileSide() * 0.24)
              .textAlign(TextAlign.Center).fontSize(this.tileSide() * 0.59).maxFontScale(1)
              .fontWeight(FontWeight.Medium)
              .fontColor(row.charAt(idx) === '7' ? '#553A10' : this.palette.bannerStart)
              .backgroundColor(row.charAt(idx) === '7' ? '#FFDA91' : (row.charAt(idx) === ' ' ? '#26FFFFFF' : '#EDFFFFFF'))
          }, (idx: number) => String(idx))
        }
      }, (row: string) => row)
    }
    .rotate({ angle: -12 })
    .margin({ right: 20 })
    .accessibilityLevel('no-hide-descendants')
  }

  @Builder
  private daily() {
    Stack({ alignContent: Alignment.End }) {
      if (this.dailyWidth() >= 268) {
        this.dailyArt()
      }
      Column({ space: 5 }) {
        Row({ space: 6 }) {
          SymbolGlyph($r('sys.symbol.calendar')).fontSize(15).fontColor([this.palette.bannerCaption])
          Text(this.dateLabel()).fontSize(13).fontColor(this.palette.bannerCaption)
        }
        Text(t('每日挑战', 'Daily puzzle', this.lang))
          .fontSize(24).minFontSize(17).maxFontSize(24).maxLines(1)
          .fontWeight(FontWeight.Bold).fontColor(Color.White)
        Text(difficultyLabel(dailyDifficultyForDate(todayIsoDate()), this.lang) + '  ·  ' +
          (this.dailyStreak > 0 ? t(`连续 ${this.dailyStreak} 天`, `${this.dailyStreak}-day streak`, this.lang) : '9×9'))
          .fontSize(13).fontColor(this.palette.bannerCaption).maxLines(2)
        Row({ space: 8 }) {
          Text(this.dailyLabel()).fontSize(14).fontWeight(FontWeight.Medium).fontColor(this.palette.bannerStart)
            .maxLines(1).maxFontScale(1.1)
          SymbolGlyph(this.dailyCompleted ? $r('sys.symbol.star_trophy') : $r('sys.symbol.chevron_forward'))
            .fontSize(13).fontColor([this.palette.bannerStart])
        }
        .height(40).padding({ left: 14, right: 12 }).borderRadius(20).margin({ top: this.layout.compactHud ? 4 : 10 })
        .backgroundColor(Color.White)
      }
      .width('100%').alignItems(HorizontalAlign.Start)
      .padding({ left: 20, top: this.layout.compactHud ? 12 : 20, bottom: this.layout.compactHud ? 12 : 20,
        right: this.dailyWidth() >= 268 ? this.tileSide() * 3 + 32 : 16 })
    }
    .width('100%').borderRadius(24).clip(true)
    .linearGradient({ angle: 120, colors: [[this.palette.bannerStart, 0], [this.palette.bannerEnd, 1]] })
    .enabled(!this.generating).accessibilityGroup(true)
    .onClick(() => {
      if (this.dailyCompleted) this.onOpenDailyLeaderboard()
      else this.onOpenDaily()
    })
  }

  private showSample(): boolean {
    return this.layout.useTwoColumnLobby && this.layout.topPaneHeight >= 600
  }

  private refreshSample(): void {
    if (!this.showSample()) return
    const paint = new BoardPaint()
    const item = this.activeGame
    const spec = getBoardSpec(item ? item.board.type : this.selectedType)
    if (item && item.savedGame) {
      paint.grid = decodeBoardToGrid(item.savedGame.currentBoard, item.board.initialBoard, spec.size)
      paint.cages = decodeCages(item.board.killerCages)
      paint.notes = decodeNotes(item.savedGame.notes, spec.size)
    } else {
      const sample = puzzleSample(this.selectedType, this.selectedDifficulty)
      paint.grid = sample.grid
      paint.cages = sample.cages
    }
    paint.palette = this.palette
    publishBoardPaint('sample', paint)
    this.sampleVersion++
  }

  private sampleSize(): number {
    const height = this.layout.topPaneHeight - (this.layout.useSideTabs ? 0 : 60)
    return Math.max(160, Math.min(this.layout.masterWidth - 32, height - 310, 392))
  }

  private sampleType(): GameType {
    return this.activeGame ? this.activeGame.board.type : this.selectedType
  }

  @Builder
  private showcase() {
    Column({ space: 12 }) {
      Row({ space: 6 }) {
        Text(this.activeGame ? t('当前对局', 'In progress', this.lang) : t('棋盘预览', 'Board preview', this.lang))
          .fontSize(17).fontWeight(FontWeight.Medium).fontColor(this.palette.onSurface).layoutWeight(1)
        Text(gameTypeLabel(this.sampleType(), this.lang)).fontSize(14).fontColor(this.palette.onSurfaceMuted)
      }.width('100%')
      CeramicBoard({
        slotId: 'sample',
        boardSize: this.sampleSize(),
        gridSize: getBoardSpec(this.sampleType()).size,
        sectionHeight: getBoardSpec(this.sampleType()).sectionHeight,
        sectionWidth: getBoardSpec(this.sampleType()).sectionWidth,
        renderVersion: this.sampleVersion,
        selectedRow: this.sampleRow,
        selectedCol: this.sampleCol,
        positionLines: true,
        highlightIdentical: true,
        showNotes: true,
        palette: this.palette,
        onCellTap: (r: number, c: number) => {
          this.sampleRow = r
          this.sampleCol = c
        }
      })
      if (this.activeGame && this.activeGame.savedGame) {
        Button(t('继续游戏', 'Resume', this.lang) + '   ·   ' + formatDurationSec(this.activeGame.savedGame.timerSec))
          .width('100%').height(46).fontSize(16).fontColor(this.palette.onPrimary).backgroundColor(this.palette.primary)
          .enabled(!this.generating)
          .onClick(() => { if (this.activeGame) this.onContinueGame(this.activeGame.board.uid) })
      }
    }
    .padding(16).width('100%').borderRadius(24).backgroundColor(this.palette.surfaceCard)
  }

  @Builder
  private resume(item: BoardWithSavedGame) {
    if (item.savedGame) {
      Row({ space: 14 }) {
        BoardPreview({
          boardString: item.savedGame.currentBoard, initialString: item.board.initialBoard, gameType: item.board.type,
          previewSize: this.layout.masterWidth >= 340 ? 100 : 76, themeKey: String(this.revision), palette: this.palette
        })
        Column({ space: 6 }) {
          Text(gameTypeLabel(item.board.type, this.lang) + ' · ' + difficultyLabel(item.board.difficulty, this.lang))
            .fontSize(17).fontWeight(FontWeight.Medium).fontColor(this.palette.onSurface)
          Text(formatDurationSec(item.savedGame.timerSec) + '   ·   ' +
            `${Math.round(boardStringProgressRatio(item.savedGame.currentBoard) * 100)}%`)
            .fontFeature('"tnum" 1').fontSize(13).fontColor(this.palette.onSurfaceMuted)
          Progress({ value: boardStringProgressRatio(item.savedGame.currentBoard) * 100, total: 100, type: ProgressType.Linear })
            .color(this.palette.primary).backgroundColor(this.palette.surfaceHigh).width('100%').height(4)
          Row({ space: 6 }) {
            SymbolGlyph($r('sys.symbol.play_fill')).fontSize(13).fontColor([this.palette.primary])
            Text(t('继续游戏', 'Resume', this.lang))
              .fontSize(16).fontWeight(FontWeight.Medium).fontColor(this.palette.primary)
          }.margin({ top: 4 })
        }.layoutWeight(1).alignItems(HorizontalAlign.Start)
      }
      .width('100%').padding(16).borderRadius(24).backgroundColor(this.palette.surfaceCard)
      .accessibilityGroup(true).enabled(!this.generating)
      .onClick(() => { this.onContinueGame(item.board.uid) })
    }
  }

  // ArkUI passes ordinary builder parameters by value. Read the selection
  // inside the builder so a changed mode updates all three groups.
  @Builder
  private segment(label: string, selected: () => boolean, action: () => void) {
    Button({ type: ButtonType.Capsule }) {
      Text(label)
        .fontSize(15).minFontSize(11).maxFontSize(15).maxLines(1)
        .fontWeight(selected() ? FontWeight.Medium : FontWeight.Regular)
        .fontColor(selected() ? this.palette.primary : this.palette.onSurfaceMuted)
    }
    .layoutWeight(1).height(40).padding({ left: 2, right: 2 })
    .backgroundColor(selected() ? (this.palette.isDark ? this.palette.primaryContainer : this.palette.surfaceCard) : Color.Transparent)
    .shadow({ radius: selected() ? 5 : 0, color: selected() ? '#16000000' : '#00000000', offsetY: 1 })
    .accessibilityText(label).accessibilityDescription(selected() ? t('已选中', 'Selected', this.lang) : '')
    .onClick(action)
  }

  @Builder
  private newPuzzle() {
    Column({ space: this.layout.compactHud ? 8 : 12 }) {
      Text(t('新对局', 'New puzzle', this.lang))
        .fontSize(20).fontWeight(FontWeight.Bold).fontColor(this.palette.onSurface)
      Row() {
        this.segment(t('经典数独', 'Classic', this.lang), () => !isKillerType(this.selectedType), () => {
          this.choose(false, getBoardSpec(this.selectedType).size, this.selectedDifficulty)
        })
        this.segment(t('杀手数独', 'Killer', this.lang), () => isKillerType(this.selectedType), () => {
          this.choose(true, getBoardSpec(this.selectedType).size, this.selectedDifficulty)
        })
      }.width('100%').padding(4).borderRadius(24).backgroundColor(this.palette.surfaceLow)
      Row() {
        ForEach([6, 9, 12], (size: number) => {
          this.segment(`${size} × ${size}`, () => getBoardSpec(this.selectedType).size === size, () => {
            this.choose(isKillerType(this.selectedType), size, this.selectedDifficulty)
          })
        }, (size: number) => String(size))
      }.width('100%').padding(4).borderRadius(24).backgroundColor(this.palette.surfaceLow)
      Row() {
        ForEach(PLAYABLE_DIFFICULTIES, (diff: GameDifficulty) => {
          this.segment(difficultyLabel(diff, this.lang), () => this.selectedDifficulty === diff, () => {
            this.choose(isKillerType(this.selectedType), getBoardSpec(this.selectedType).size, diff)
          })
        }, (diff: GameDifficulty) => diff)
      }.width('100%').padding(4).borderRadius(24).backgroundColor(this.palette.surfaceLow)
      Button(this.generating ? t('正在生成…', 'Generating…', this.lang) : t('开始新局', 'Start game', this.lang))
        .width('100%').height(50).margin({ top: 6 }).fontSize(17).fontWeight(FontWeight.Medium)
        .fontColor(this.palette.onPrimary).backgroundColor(this.palette.primary)
        .enabled(!this.generating).onClick(() => { this.startGame() })
    }
    .padding(this.layout.detailWidth < 320 ? 12 : 18)
    .width('100%').alignItems(HorizontalAlign.Start)
    .backgroundColor(this.palette.surfaceCard).borderRadius(24)
  }

  @Builder
  private metric(value: () => number, title: string) {
    Column({ space: 3 }) {
      Text(String(value())).fontSize(21).fontWeight(FontWeight.Bold).fontColor(this.palette.onSurface)
      Text(title).fontSize(12).fontColor(this.palette.onSurfaceMuted).maxLines(1)
    }.layoutWeight(1).accessibilityGroup(true)
      .onClick(() => { this.onOpenStatistics() })
  }

  @Builder
  private summary() {
    Row() {
      this.metric(() => this.completedCount, t('已完成', 'Solved', this.lang))
      this.metric(() => this.currentStreak, t('当前连胜', 'Win streak', this.lang))
      Divider().vertical(true).height(32).color(this.palette.outlineSoft)
      Column({ space: 4 }) {
        SymbolGlyph($r('sys.symbol.star_trophy')).fontSize(23).fontColor([this.palette.primary])
        Text(t('排行榜', 'Ranks', this.lang)).fontSize(12).fontColor(this.palette.onSurfaceMuted)
      }.layoutWeight(1).accessibilityGroup(true).onClick(() => { this.onOpenLeaderboard() })
    }
    .width('100%').padding({ top: 16, bottom: 16 }).borderRadius(24).backgroundColor(this.palette.surfaceCard)
  }

  @Builder
  private recent() {
    if (this.recentGames.length > (this.activeGame ? 1 : 0)) {
      Column() {
        Row() {
          Text(t('最近对局', 'Recent games', this.lang)).fontSize(17).fontWeight(FontWeight.Medium)
            .fontColor(this.palette.onSurface).layoutWeight(1)
          Button(t('全部', 'All', this.lang)).fontSize(14).height(40).fontColor(this.palette.primary)
            .backgroundColor(Color.Transparent).onClick(() => { this.onOpenHistory() })
        }.width('100%')
        ForEach(this.recentGames, (item: BoardWithSavedGame) => {
          if (item.board.uid !== this.activeGame?.board.uid && item.savedGame && item.savedGame.canContinue) {
            Row({ space: 10 }) {
              BoardPreview({ boardString: item.savedGame.currentBoard, initialString: item.board.initialBoard,
                gameType: item.board.type, previewSize: 48, themeKey: String(this.revision), palette: this.palette })
              Column({ space: 4 }) {
                Text(gameTypeLabel(item.board.type, this.lang) + ' · ' + difficultyLabel(item.board.difficulty, this.lang))
                  .fontSize(15).fontColor(this.palette.onSurface)
                Text(formatDurationSec(item.savedGame.timerSec)).fontSize(13).fontColor(this.palette.onSurfaceMuted)
              }.alignItems(HorizontalAlign.Start).layoutWeight(1)
              SymbolGlyph($r('sys.symbol.chevron_forward')).fontSize(16).fontColor([this.palette.onSurfaceMuted])
            }.width('100%').padding({ top: 8, bottom: 8 }).accessibilityGroup(true)
              .onClick(() => { this.onContinueGame(item.board.uid) })
          }
        }, (item: BoardWithSavedGame) => String(item.board.uid))
      }.width('100%').padding(16).borderRadius(24).backgroundColor(this.palette.surfaceCard)
    }
  }

  build() {
    Scroll() {
      Column({ space: this.layout.compactHud ? 10 : 16 }) {
        this.header()
        if (this.layout.useTwoColumnLobby) {
          Row({ space: this.layout.paneGap }) {
            Column({ space: 16 }) {
              if (this.showSample()) {
                this.showcase()
              } else {
                if (this.activeGame) { this.resume(this.activeGame) }
                this.daily()
              }
              this.summary()
            }.width(this.layout.masterWidth)
            Column({ space: 16 }) {
              if (this.showSample()) { this.daily() }
              this.newPuzzle()
              this.recent()
            }.width(this.layout.detailWidth)
          }.width('100%').alignItems(VerticalAlign.Top)
        } else {
          if (this.activeGame) { this.resume(this.activeGame) }
          if (this.activeGame && this.layout.compactHud) {
            this.newPuzzle()
            this.daily()
          } else {
            this.daily()
            this.newPuzzle()
          }
          this.summary()
          this.recent()
        }
      }
      .width('100%').constraintSize({ maxWidth: this.layout.contentMaxWidth })
      .padding({ left: this.layout.pagePaddingH, right: this.layout.pagePaddingH, top: 8, bottom: 20 })
    }
    .width('100%').height('100%').scrollBar(BarState.Off).edgeEffect(EdgeEffect.Spring)
    .align(Alignment.Top)
  }
}
