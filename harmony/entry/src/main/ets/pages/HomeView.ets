import { BoardPreview } from '../components/BoardPreview'
import { boardStringProgressRatio, formatDurationSec } from '../core/GameEngine'
import { dailyDifficultyForDate } from '../core/Generator'
import { todayIsoDate } from '../core/Random'
import {
  BoardWithSavedGame,
  GameDifficulty,
  GameType,
  PLAYABLE_DIFFICULTIES,
  PLAYABLE_GAME_TYPES,
  difficultyStars
} from '../core/Types'
import { AdaptiveLayoutPlan } from '../core/Viewport'
import { ResolvedLang, difficultyLabel, formatRelativeTime, gameTypeLabel, t } from '../i18n/Strings'
import { AVATAR_PALETTE, ThemePalette } from '../theme/Palette'
import { sharedUi } from '../ui/LiveModel'

const SHOWCASE_ART_BOARD: string =
  '530070000' +
  '600195000' +
  '098000060' +
  '800060003' +
  '400803001' +
  '700020006' +
  '060000280' +
  '000419005' +
  '000080079'

@Component
export struct HomeView {
  @Prop lang: ResolvedLang = 'zh'
  @Prop completedCount: number = 0
  @Prop currentStreak: number = 0
  @Prop dailyStreak: number = 0
  @Prop dailyCompleted: boolean = false
  @Prop dailyInProgressPct: number = -1
  @Prop dailyGaveUp: boolean = false
  @Prop selectedDifficulty: GameDifficulty = GameDifficulty.Moderate
  @Prop selectedType: GameType = GameType.Default9x9
  @Prop isSignedIn: boolean = false
  @Prop userDisplayName: string = ''
  @Prop userAvatarSeed: number = 0
  @Prop pendingScoreCount: number = 0
  @Prop generating: boolean = false
  @Prop revision: number = 0

  @StorageProp('uiTick') @Watch('syncLive') uiTick: number = 0
  activeGame: BoardWithSavedGame | null = null
  recentGames: BoardWithSavedGame[] = []
  layout!: AdaptiveLayoutPlan
  palette!: ThemePalette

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
  onOpenFolders: () => void = () => {}
  onOpenLearn: () => void = () => {}
  onOpenMore: () => void = () => {}

  @State private showModePicker: boolean = false
  @State private showRecentSheet: boolean = false
  @State private showConfirmReplace: boolean = false

  private syncLive(): void {
    if (this.uiTick <= 0) return
    this.activeGame = sharedUi.activeGame
    this.recentGames = sharedUi.recentGames
    this.layout = sharedUi.layout
    this.palette = sharedUi.palette
  }

  aboutToAppear(): void {
    this.syncLive()
  }

  private todayDate(): string {
    return todayIsoDate()
  }

  private todayDifficulty(): GameDifficulty {
    return dailyDifficultyForDate(this.todayDate())
  }

  private starStr(diff: GameDifficulty): string {
    let s = ''
    const n = difficultyStars(diff)
    for (let i = 0; i < n; i++) s += '★'
    return s
  }

  private avatarBg(): string {
    const idx = Math.abs(this.userAvatarSeed) % AVATAR_PALETTE.length
    return AVATAR_PALETTE[idx]
  }

  private avatarInitial(): string {
    if (!this.isSignedIn || this.userDisplayName.trim().length === 0) return '☁'
    return this.userDisplayName.trim().charAt(0).toUpperCase()
  }

  private triggerNewGame(): void {
    if (this.activeGame && this.activeGame.savedGame && !this.activeGame.savedGame.completed) {
      this.showConfirmReplace = true
    } else {
      this.onStartNewGame(this.selectedType, this.selectedDifficulty)
    }
  }

  @Builder
  private buildTopHud() {
    Row({ space: 8 }) {
      // Statistics pill (completed + streak)
      Row({ space: 8 }) {
        Text(`🏆 ${this.completedCount}`)
          .fontSize(13)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.palette.onSurface)
          .fontFeature('"tnum" 1')
        Text(`🔥 ${this.currentStreak}`)
          .fontSize(13)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.palette.primary)
          .fontFeature('"tnum" 1')
      }
      .height(38)
      .padding({ left: 12, right: 12 })
      .backgroundColor(this.palette.surfaceCard)
      .borderRadius(999)
      .border({ width: 1, color: this.palette.outlineSoft })
      .onClick(() => { this.onOpenStatistics() })

      Blank()

      // Medallion icon buttons: Leaderboard, History, Settings, Account
      this.medallion('🏅', () => { this.onOpenLeaderboard() })
      this.medallion('🕘', () => { this.onOpenHistory() })
      this.medallion('⚙', () => { this.onOpenSettings() })

      Stack({ alignContent: Alignment.BottomEnd }) {
        Row() {
          Text(this.avatarInitial())
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.isSignedIn ? '#FFFFFF' : this.palette.onSurface)
        }
        .width(38)
        .height(38)
        .justifyContent(FlexAlign.Center)
        .alignItems(VerticalAlign.Center)
        .backgroundColor(this.isSignedIn ? this.avatarBg() : this.palette.surfaceCard)
        .borderRadius(19)
        .border({ width: 1, color: this.isSignedIn ? this.avatarBg() : this.palette.outlineSoft })

        if (this.isSignedIn) {
          Row()
            .width(10)
            .height(10)
            .borderRadius(5)
            .backgroundColor(this.pendingScoreCount > 0 ? this.palette.gold : '#38C172')
            .border({ width: 1.5, color: this.palette.background })
        }
      }
      .onClick(() => { this.onOpenAccount() })
    }
    .width('100%')
  }

  @Builder
  private medallion(icon: string, action: () => void) {
    Row() {
      Text(icon).fontSize(16)
    }
    .width(38)
    .height(38)
    .justifyContent(FlexAlign.Center)
    .alignItems(VerticalAlign.Center)
    .backgroundColor(this.palette.surfaceCard)
    .borderRadius(19)
    .border({ width: 1, color: this.palette.outlineSoft })
    .onClick(action)
  }

  @Builder
  private buildDailyCard() {
    Row({ space: 12 }) {
      // Calendar badge
      Column({ space: 1 }) {
        Text(this.todayDate().slice(5, 7) + t('月', '', this.lang))
          .fontSize(10)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.palette.onPrimary)
        Text(this.todayDate().slice(8, 10))
          .fontSize(18)
          .fontWeight(FontWeight.Bold)
          .fontColor(this.palette.onPrimary)
          .fontFeature('"tnum" 1')
      }
      .width(46)
      .height(50)
      .justifyContent(FlexAlign.Center)
      .alignItems(HorizontalAlign.Center)
      .backgroundColor(this.dailyCompleted ? this.palette.secondary : this.palette.primary)
      .borderRadius(12)

      Column({ space: 3 }) {
        Row({ space: 6 }) {
          Text(t('每日挑战', 'Daily Challenge', this.lang))
            .fontSize(15)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.palette.onSurface)
          Text(this.starStr(this.todayDifficulty()))
            .fontSize(11)
            .fontColor(this.palette.primary)
        }
        Text(
          this.dailyCompleted
            ? t(`今日已完成 · 连续 ${this.dailyStreak} 天 · 查看榜单`, `Completed · ${this.dailyStreak}-day streak · Leaderboard`, this.lang)
            : (this.dailyGaveUp
              ? t(`已结束 · 点击重新挑战 · 连续 ${this.dailyStreak} 天`, `Ended · Tap to retry · ${this.dailyStreak}-day streak`, this.lang)
              : (this.dailyInProgressPct >= 0
                ? t(`进行中 ${this.dailyInProgressPct}% · 连续 ${this.dailyStreak} 天`, `In progress ${this.dailyInProgressPct}% · ${this.dailyStreak}-day streak`, this.lang)
                : t(`${difficultyLabel(this.todayDifficulty(), this.lang)} 9×9 · 连续 ${this.dailyStreak} 天`, `${difficultyLabel(this.todayDifficulty(), this.lang)} 9×9 · ${this.dailyStreak}-day streak`, this.lang)))
        )
          .fontSize(12)
          .fontColor(this.palette.onSurfaceMuted)
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
      }
      .layoutWeight(1)
      .alignItems(HorizontalAlign.Start)

      Text(this.dailyCompleted ? '🏆' : '›')
        .fontSize(18)
        .fontWeight(FontWeight.Bold)
        .fontColor(this.palette.primary)
    }
    .width('100%')
    .padding(12)
    .backgroundColor(this.palette.surfaceCard)
    .borderRadius(16)
    .border({ width: 1, color: this.dailyCompleted ? this.palette.secondary : this.palette.outlineSoft })
    .onClick(() => {
      if (this.dailyCompleted) this.onOpenDailyLeaderboard()
      else this.onOpenDaily()
    })
  }

  @Builder
  private buildShowcaseCard() {
    Column({ space: 12 }) {
      if (this.activeGame && this.activeGame.savedGame) {
        Row({ space: 14 }) {
          BoardPreview({
            boardString: this.activeGame.savedGame.currentBoard,
            initialString: this.activeGame.board.initialBoard,
            gameType: this.activeGame.board.type,
            previewSize: this.layout.compactHud ? 88 : 104,
            themeKey: `${this.palette.primary}_${this.palette.isDark}_${this.revision}`,
            palette: this.palette
          })
          Column({ space: 6 }) {
            Text(t('当前对局', 'Active Puzzle', this.lang))
              .fontSize(11)
              .fontWeight(FontWeight.Medium)
              .fontColor(this.palette.primary)
            Text(`${gameTypeLabel(this.activeGame.board.type, this.lang)} · ${difficultyLabel(this.activeGame.board.difficulty, this.lang)}`)
              .fontSize(16)
              .fontWeight(FontWeight.Bold)
              .fontColor(this.palette.onSurface)
            Row({ space: 10 }) {
              Text(`⏱ ${formatDurationSec(this.activeGame.savedGame.timerSec)}`)
                .fontSize(12)
                .fontColor(this.palette.onSurfaceMuted)
                .fontFeature('"tnum" 1')
              Text(formatRelativeTime(this.activeGame.savedGame.lastPlayed, this.lang))
                .fontSize(12)
                .fontColor(this.palette.onSurfaceMuted)
            }
            // Progress bar
            Stack({ alignContent: Alignment.Start }) {
              Row()
                .width('100%')
                .height(6)
                .backgroundColor(this.palette.surfaceHigh)
                .borderRadius(999)
              Row()
                .width(`${Math.round(boardStringProgressRatio(this.activeGame.savedGame.currentBoard) * 100)}%`)
                .height(6)
                .backgroundColor(this.palette.primary)
                .borderRadius(999)
            }
            .width('100%')
            .height(6)

            if (this.recentGames.length > 1) {
              Text(t(`最近 ${this.recentGames.length} 局可继续 ›`, `${this.recentGames.length} recent games ›`, this.lang))
                .fontSize(12)
                .fontWeight(FontWeight.Medium)
                .fontColor(this.palette.primary)
                .margin({ top: 2 })
                .onClick(() => { this.showRecentSheet = true })
            }
          }
          .layoutWeight(1)
          .alignItems(HorizontalAlign.Start)
        }
        .width('100%')
        .onClick(() => {
          if (this.activeGame) this.onContinueGame(this.activeGame.board.uid)
        })
      } else {
        Column({ space: 10 }) {
          BoardPreview({
            boardString: SHOWCASE_ART_BOARD,
            initialString: SHOWCASE_ART_BOARD,
            gameType: GameType.Default9x9,
            previewSize: this.layout.compactHud ? 120 : 148,
            themeKey: `${this.palette.primary}_${this.palette.isDark}`,
            palette: this.palette
          })
          Text('LibreSudoku')
            .fontSize(22)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.palette.onSurface)
          Text(t('从容落子，随时续局', 'Calm tabletop puzzles, offline first', this.lang))
            .fontSize(13)
            .fontColor(this.palette.onSurfaceMuted)
        }
        .width('100%')
        .alignItems(HorizontalAlign.Center)
        .padding({ top: 6, bottom: 6 })
      }
    }
    .width('100%')
    .padding(14)
    .backgroundColor(this.palette.surfaceCard)
    .borderRadius(18)
    .border({ width: 1, color: this.palette.outlineSoft })
  }

  @Builder
  private buildPlayConsole() {
    Column({ space: 12 }) {
      // Mode selector card
      Row({ space: 12 }) {
        Column({ space: 2 }) {
          Text(t('难度与棋盘', 'Mode & Difficulty', this.lang))
            .fontSize(11)
            .fontColor(this.palette.onSurfaceMuted)
          Row({ space: 8 }) {
            Text(gameTypeLabel(this.selectedType, this.lang))
              .fontSize(15)
              .fontWeight(FontWeight.Bold)
              .fontColor(this.palette.onSurface)
            Text('·')
              .fontColor(this.palette.onSurfaceMuted)
            Text(difficultyLabel(this.selectedDifficulty, this.lang))
              .fontSize(15)
              .fontWeight(FontWeight.Medium)
              .fontColor(this.palette.primary)
          }
        }
        .layoutWeight(1)
        .alignItems(HorizontalAlign.Start)

        Text(t('切换 ▾', 'Change ▾', this.lang))
          .fontSize(13)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.palette.onPrimaryContainer)
          .padding({ left: 10, right: 10, top: 6, bottom: 6 })
          .backgroundColor(this.palette.primaryContainer)
          .borderRadius(999)
      }
      .width('100%')
      .padding(14)
      .backgroundColor(this.palette.surfaceCard)
      .borderRadius(16)
      .border({ width: 1, color: this.palette.outlineSoft })
      .onClick(() => { this.showModePicker = true })

      // Primary tactile Play / Continue button
      if (this.activeGame && this.activeGame.savedGame && this.activeGame.savedGame.canContinue) {
        Column() {
          Button(t('继续游戏', 'Continue Game', this.lang))
            .width('100%')
            .height(50)
            .fontSize(16)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.palette.onPrimary)
            .backgroundColor(this.palette.primary)
            .borderRadius(14)
            .onClick(() => {
              if (this.activeGame) this.onContinueGame(this.activeGame.board.uid)
            })
        }
        .width('100%')
        .padding({ bottom: 3 })
        .backgroundColor(this.palette.keycapActiveLip)
        .borderRadius(15)

        Button(
          this.generating
            ? t('正在生成棋盘…', 'Generating puzzle…', this.lang)
            : t('开始新局', 'New Game', this.lang)
        )
          .width('100%')
          .height(44)
          .fontSize(15)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.palette.onPrimaryContainer)
          .backgroundColor(this.palette.primaryContainer)
          .borderRadius(13)
          .enabled(!this.generating)
          .onClick(() => { this.triggerNewGame() })
      } else {
        Column() {
          Button(
            this.generating
              ? t('正在生成棋盘…', 'Generating puzzle…', this.lang)
              : t('开始游戏', 'Play', this.lang)
          )
            .width('100%')
            .height(52)
            .fontSize(16)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.palette.onPrimary)
            .backgroundColor(this.palette.primary)
            .borderRadius(14)
            .enabled(!this.generating)
            .onClick(() => { this.triggerNewGame() })
        }
        .width('100%')
        .padding({ bottom: 3 })
        .backgroundColor(this.palette.keycapActiveLip)
        .borderRadius(15)
      }

      // Bottom navigation links: Folders, Learn, More
      Row({ space: 8 }) {
        this.footerPill('📁', t('题库', 'Folders', this.lang), () => { this.onOpenFolders() })
        this.footerPill('📖', t('教学', 'Learn', this.lang), () => { this.onOpenLearn() })
        this.footerPill('⋯', t('更多', 'More', this.lang), () => { this.onOpenMore() })
      }
      .width('100%')
    }
    .width('100%')
  }

  @Builder
  private footerPill(icon: string, label: string, action: () => void) {
    Row({ space: 6 }) {
      Text(icon).fontSize(15)
      Text(label)
        .fontSize(13)
        .fontWeight(FontWeight.Medium)
        .fontColor(this.palette.onSurface)
    }
    .layoutWeight(1)
    .height(42)
    .justifyContent(FlexAlign.Center)
    .alignItems(VerticalAlign.Center)
    .backgroundColor(this.palette.surfaceCard)
    .borderRadius(12)
    .border({ width: 1, color: this.palette.outlineSoft })
    .onClick(action)
  }

  @Builder
  private buildModePickerOverlay() {
    Stack({ alignContent: Alignment.Bottom }) {
      Column()
        .width('100%')
        .height('100%')
        .backgroundColor('#66000000')
        .onClick(() => { this.showModePicker = false })

      Column({ space: 14 }) {
        Row() {
          Text(t('选择棋盘与难度', 'Choose Board & Difficulty', this.lang))
            .fontSize(17)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.palette.onSurface)
          Blank()
          Text('✕')
            .fontSize(18)
            .fontColor(this.palette.onSurfaceMuted)
            .padding(6)
            .onClick(() => { this.showModePicker = false })
        }
        .width('100%')

        Text(t('难度', 'Difficulty', this.lang))
          .fontSize(13)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.palette.onSurfaceMuted)
          .width('100%')

        Row({ space: 8 }) {
          ForEach(PLAYABLE_DIFFICULTIES, (diff: GameDifficulty) => {
            Column({ space: 2 }) {
              Text(difficultyLabel(diff, this.lang))
                .fontSize(13)
                .fontWeight(FontWeight.Medium)
                .fontColor(this.selectedDifficulty === diff ? this.palette.onPrimary : this.palette.onSurface)
              Text(this.starStr(diff))
                .fontSize(10)
                .fontColor(this.selectedDifficulty === diff ? this.palette.onPrimary : this.palette.primary)
            }
            .layoutWeight(1)
            .height(48)
            .justifyContent(FlexAlign.Center)
            .alignItems(HorizontalAlign.Center)
            .backgroundColor(this.selectedDifficulty === diff ? this.palette.primary : this.palette.surfaceLow)
            .borderRadius(12)
            .onClick(() => { this.onSelectMode(this.selectedType, diff) })
          }, (d: GameDifficulty) => `diff_${d}`)
        }
        .width('100%')

        Text(t('棋盘类型', 'Board Type', this.lang))
          .fontSize(13)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.palette.onSurfaceMuted)
          .width('100%')

        Flex({ wrap: FlexWrap.Wrap, justifyContent: FlexAlign.SpaceBetween }) {
          ForEach(PLAYABLE_GAME_TYPES, (gt: GameType) => {
            Row({ space: 6 }) {
              Text(gt.startsWith('Killer') ? '❖' : '▦')
                .fontSize(14)
                .fontColor(this.selectedType === gt ? this.palette.onPrimary : this.palette.primary)
              Text(gameTypeLabel(gt, this.lang))
                .fontSize(13)
                .fontWeight(FontWeight.Medium)
                .fontColor(this.selectedType === gt ? this.palette.onPrimary : this.palette.onSurface)
            }
            .width('48.5%')
            .height(44)
            .padding({ left: 12, right: 12 })
            .margin({ bottom: 8 })
            .backgroundColor(this.selectedType === gt ? this.palette.primary : this.palette.surfaceLow)
            .borderRadius(12)
            .alignItems(VerticalAlign.Center)
            .onClick(() => { this.onSelectMode(gt, this.selectedDifficulty) })
          }, (gt: GameType) => `gt_${gt}`)
        }
        .width('100%')

        Button(t('完成', 'Done', this.lang))
          .width('100%')
          .height(44)
          .fontColor(this.palette.onPrimary)
          .backgroundColor(this.palette.primary)
          .borderRadius(12)
          .onClick(() => { this.showModePicker = false })
      }
      .width('100%')
      .constraintSize({ maxWidth: 540 })
      .padding(20)
      .backgroundColor(this.palette.surfaceCard)
      .borderRadius({ topLeft: 22, topRight: 22 })
    }
    .width('100%')
    .height('100%')
  }

  @Builder
  private buildRecentSheetOverlay() {
    Stack({ alignContent: Alignment.Bottom }) {
      Column()
        .width('100%')
        .height('100%')
        .backgroundColor('#66000000')
        .onClick(() => { this.showRecentSheet = false })

      Column({ space: 12 }) {
        Row() {
          Text(t('最近进行中的对局', 'Recent Playable Games', this.lang))
            .fontSize(17)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.palette.onSurface)
          Blank()
          Text('✕')
            .fontSize(18)
            .fontColor(this.palette.onSurfaceMuted)
            .padding(6)
            .onClick(() => { this.showRecentSheet = false })
        }
        .width('100%')

        ForEach(this.recentGames, (item: BoardWithSavedGame) => {
          Row({ space: 12 }) {
            BoardPreview({
              boardString: item.savedGame ? item.savedGame.currentBoard : item.board.initialBoard,
              initialString: item.board.initialBoard,
              gameType: item.board.type,
              previewSize: 56,
              themeKey: `${this.palette.primary}_${this.palette.isDark}`,
              palette: this.palette
            })
            Column({ space: 3 }) {
              Text(`${gameTypeLabel(item.board.type, this.lang)} · ${difficultyLabel(item.board.difficulty, this.lang)}`)
                .fontSize(14)
                .fontWeight(FontWeight.Medium)
                .fontColor(this.palette.onSurface)
              Text(
                item.savedGame
                  ? `${formatDurationSec(item.savedGame.timerSec)} · ${Math.round(boardStringProgressRatio(item.savedGame.currentBoard) * 100)}%`
                  : '0%'
              )
                .fontSize(12)
                .fontColor(this.palette.onSurfaceMuted)
            }
            .layoutWeight(1)
            .alignItems(HorizontalAlign.Start)

            Text(t('继续', 'Resume', this.lang))
              .fontSize(13)
              .fontWeight(FontWeight.Medium)
              .fontColor(this.palette.primary)
          }
          .width('100%')
          .padding(10)
          .backgroundColor(this.palette.surfaceLow)
          .borderRadius(12)
          .onClick(() => {
            this.showRecentSheet = false
            this.onContinueGame(item.board.uid)
          })
        }, (item: BoardWithSavedGame) => `recent_${item.board.uid}`)
      }
      .width('100%')
      .constraintSize({ maxWidth: 540 })
      .padding(20)
      .backgroundColor(this.palette.surfaceCard)
      .borderRadius({ topLeft: 22, topRight: 22 })
    }
    .width('100%')
    .height('100%')
  }

  @Builder
  private buildConfirmReplaceOverlay() {
    Stack({ alignContent: Alignment.Center }) {
      Column()
        .width('100%')
        .height('100%')
        .backgroundColor('#66000000')
        .onClick(() => { this.showConfirmReplace = false })

      Column({ space: 14 }) {
        Text(t('开始新对局？', 'Start a new game?', this.lang))
          .fontSize(18)
          .fontWeight(FontWeight.Bold)
          .fontColor(this.palette.onSurface)
        Text(t(
          '当前未完成的对局将保留在历史记录中（仍可随时继续），但当前连胜会被重置。',
          'Your unfinished puzzle will remain resumable in History, though starting a new game resets your win streak.',
          this.lang
        ))
          .fontSize(14)
          .lineHeight(20)
          .fontColor(this.palette.onSurfaceMuted)
        Row({ space: 10 }) {
          Button(t('取消', 'Cancel', this.lang))
            .layoutWeight(1)
            .height(42)
            .fontColor(this.palette.onSurface)
            .backgroundColor(this.palette.surfaceLow)
            .borderRadius(11)
            .onClick(() => { this.showConfirmReplace = false })
          Button(t('开始新局', 'New Game', this.lang))
            .layoutWeight(1)
            .height(42)
            .fontColor(this.palette.onPrimary)
            .backgroundColor(this.palette.primary)
            .borderRadius(11)
            .onClick(() => {
              this.showConfirmReplace = false
              this.onStartNewGame(this.selectedType, this.selectedDifficulty)
            })
        }
        .width('100%')
      }
      .width('86%')
      .constraintSize({ maxWidth: 380 })
      .padding(20)
      .backgroundColor(this.palette.surfaceCard)
      .borderRadius(18)
    }
    .width('100%')
    .height('100%')
  }

  build() {
    Stack() {
      Scroll() {
        Column({ space: 14 }) {
          this.buildTopHud()

          if (this.layout.useTwoColumnLobby) {
            Row({ space: this.layout.hingeGapX > 0 ? this.layout.hingeGapX : 22 }) {
              Column({ space: 14 }) {
                this.buildDailyCard()
                this.buildShowcaseCard()
              }
              .layoutWeight(1)

              Column({ space: 14 }) {
                this.buildPlayConsole()
              }
              .layoutWeight(1)
              .justifyContent(FlexAlign.Center)
            }
            .width('100%')
            .alignItems(VerticalAlign.Top)
          } else {
            Column({ space: 14 }) {
              this.buildDailyCard()
              this.buildShowcaseCard()
              this.buildPlayConsole()
            }
            .width('100%')
          }
        }
        .width('100%')
        .constraintSize({ maxWidth: this.layout.useTwoColumnLobby ? 960 : 520 })
        .padding({ left: this.layout.pagePaddingH, right: this.layout.pagePaddingH, top: 8, bottom: 20 })
      }
      .width('100%')
      .height('100%')
      .scrollBar(BarState.Off)
      .edgeEffect(EdgeEffect.Spring)

      if (this.showModePicker) {
        this.buildModePickerOverlay()
      }
      if (this.showRecentSheet) {
        this.buildRecentSheetOverlay()
      }
      if (this.showConfirmReplace) {
        this.buildConfirmReplaceOverlay()
      }
    }
    .width('100%')
    .height('100%')
  }
}
