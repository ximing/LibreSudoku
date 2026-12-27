import { CeramicBoard } from '../components/CeramicBoard'
import { GameBottomControls, GameModeStatusSlot, GameStatusHud } from '../components/GameControls'
import { encodeGridToString } from '../core/Codec'
import {
  ActiveGameState,
  GameMoveResult,
  applyActiveAdvancedHint,
  boardProgressRatio,
  clearNotesForState,
  cloneState,
  computeNotesForState,
  formatDurationSec,
  giveUpGame,
  redoMove,
  remainingDigitCounts,
  requestAdvancedHint,
  restartGame,
  tapBoardCell,
  tapEraseToolbar,
  tapNumberKey,
  undoMove,
  useRegularHint
} from '../core/GameEngine'
import { AppSettings, CellCoord, MistakesMethod } from '../core/Types'
import { AdaptiveLayoutPlan, computeKeyboardColumns } from '../core/Viewport'
import {
  ResolvedLang,
  advancedHintDescription,
  advancedHintTitle,
  difficultyLabel,
  gameTypeLabel,
  t
} from '../i18n/Strings'
import { triggerHaptic } from '../data/HarmonyPersistence'
import { ThemePalette } from '../theme/Palette'
import { BoardPaint, publishBoardPaint, sharedUi } from '../ui/LiveModel'

interface ConfettiParticle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  color: string
  angle: number
  spin: number
}

@Component
export struct GameView {
  @Prop lang: ResolvedLang = 'zh'
  @Prop @Watch('onUiTick') stateVersion: number = 0
  @Prop bestTimeSec: number | null = null
  @Prop avgTimeSec: number | null = null
  @StorageProp('uiTick') @Watch('onUiTick') uiTick: number = 0
  gameState!: ActiveGameState
  settings!: AppSettings
  layout!: AdaptiveLayoutPlan
  palette!: ThemePalette

  onStateChanged: (next: ActiveGameState, result: GameMoveResult | null) => void = () => {}
  onBack: () => void = () => {}
  onOpenSettings: (category?: string) => void = () => {}
  onCopyBoardString: (boardText: string) => void = () => {}
  onDismissFirstGame: () => void = () => {}
  onStartNewGame: () => void = () => {}

  @State private showMoreMenu: boolean = false
  @State private showNotesMenu: boolean = false
  @State private showUndoMenu: boolean = false
  @State private showGiveUpConfirm: boolean = false
  @State private showRestartConfirm: boolean = false
  @State private noAdvancedHintBanner: boolean = false
  @State private shimmerProgress: number = 0
  @State private shakeProgress: number = 0
  @State private popProgress: number = 0
  @State @Watch('onUiTick') private animTick: number = 0
  @State private confettiActive: boolean = false

  private shimmerCells: CellCoord[] = []
  private shimmerOrigin: CellCoord | null = null
  private shakeCell: CellCoord | null = null
  private popCell: CellCoord | null = null
  private animTimerId: number = -1
  private confettiTimerId: number = -1
  private confettiParticles: ConfettiParticle[] = []
  private confettiCtxSettings: RenderingContextSettings = new RenderingContextSettings(true)
  private confettiCtx: CanvasRenderingContext2D = new CanvasRenderingContext2D(this.confettiCtxSettings)

  aboutToDisappear(): void {
    if (this.animTimerId >= 0) {
      clearInterval(this.animTimerId)
      this.animTimerId = -1
    }
    if (this.confettiTimerId >= 0) {
      clearInterval(this.confettiTimerId)
      this.confettiTimerId = -1
    }
  }

  private syncLive(): void {
    if (this.uiTick <= 0) return
    if (sharedUi.game) this.gameState = sharedUi.game
    this.settings = sharedUi.settings
    this.layout = sharedUi.layout
    this.palette = sharedUi.palette
  }

  private onUiTick(): void {
    this.syncLive()
    if (this.gameState) this.publishGamePaint()
  }

  aboutToAppear(): void {
    this.onUiTick()
  }

  private confettiSide(): number {
    const side = sharedUi.layout.boardSize > 0 ? sharedUi.layout.boardSize : this.layout.boardSize
    return Math.max(240, side)
  }

  private publishGamePaint(): void {
    const gs = this.gameState
    const paint = new BoardPaint()
    paint.grid = gs.grid
    paint.solvedValues = gs.solvedValues
    paint.notes = gs.notes
    paint.cages = gs.cages
    paint.hintTarget = gs.activeAdvancedHint ? gs.activeAdvancedHint.targetCell : null
    paint.hintHelpCells = gs.activeAdvancedHint ? gs.activeAdvancedHint.helpCells : []
    paint.shimmerCells = this.shimmerCells
    paint.shimmerOrigin = this.shimmerOrigin
    paint.shakeCell = this.shakeCell
    paint.popCell = this.popCell
    paint.palette = this.palette
    paint.zoomKey = `${gs.boardUid}_${gs.size}`
    publishBoardPaint('game', paint)
  }

  private launchConfetti(): void {
    const colors: string[] = ['#2E7D4F', '#D7B473', '#2C63B8', '#E06C53', '#7A4DA8', '#1B9AAA']
    const list: ConfettiParticle[] = []
    for (let i = 0; i < 42; i++) {
      list.push({
        x: 0.1 + Math.random() * 0.8,
        y: -0.05 - Math.random() * 0.25,
        vx: (Math.random() - 0.5) * 0.016,
        vy: 0.012 + Math.random() * 0.018,
        size: 5 + Math.random() * 6,
        color: colors[i % colors.length],
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 0.25
      })
    }
    this.confettiParticles = list
    this.confettiActive = true
    let frame = 0
    if (this.confettiTimerId >= 0) clearInterval(this.confettiTimerId)
    this.confettiTimerId = setInterval(() => {
      frame++
      const c = this.confettiCtx
      const w = this.confettiSide()
      const h = w
      c.clearRect(0, 0, w, h)
      const alpha = Math.max(0, 1 - frame / 90)
      c.globalAlpha = alpha
      for (let i = 0; i < this.confettiParticles.length; i++) {
        const p = this.confettiParticles[i]
        p.x += p.vx
        p.y += p.vy
        p.vy += 0.00045
        p.angle += p.spin
        c.save()
        c.translate(p.x * w, p.y * h)
        c.rotate(p.angle)
        c.fillStyle = p.color
        c.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2)
        c.restore()
      }
      c.globalAlpha = 1
      if (frame >= 90) {
        this.confettiActive = false
        clearInterval(this.confettiTimerId)
        this.confettiTimerId = -1
      }
    }, 24)
  }

  private triggerAnimations(res: GameMoveResult): void {
    if (res.mistakeCell) {
      triggerHaptic('error')
    } else if (res.justWon || res.completedUnitCells.length > 0) {
      triggerHaptic('celebrate')
    } else if (res.effect === 'place' || res.effect === 'draft' || res.effect === 'erase') {
      triggerHaptic('tap')
    }
    if (res.justWon) {
      this.launchConfetti()
    }
    if (res.placedCell) {
      this.popCell = res.placedCell
      this.popProgress = 0.01
    }
    if (res.mistakeCell) {
      this.shakeCell = res.mistakeCell
      this.shakeProgress = 0.01
    }
    if (res.completedUnitCells.length > 0) {
      this.shimmerCells = res.completedUnitCells
      this.shimmerOrigin = res.completedUnitOrigin
      this.shimmerProgress = 0.01
    }
    if (this.animTimerId < 0 && (this.popProgress > 0 || this.shakeProgress > 0 || this.shimmerProgress > 0)) {
      this.animTimerId = setInterval(() => {
        let active = false
        if (this.popProgress > 0) {
          this.popProgress += 0.14
          if (this.popProgress >= 1) this.popProgress = 0
          else active = true
        }
        if (this.shakeProgress > 0) {
          this.shakeProgress += 0.11
          if (this.shakeProgress >= 1) this.shakeProgress = 0
          else active = true
        }
        if (this.shimmerProgress > 0) {
          this.shimmerProgress += 0.055
          if (this.shimmerProgress >= 1) this.shimmerProgress = 0
          else active = true
        }
        this.animTick++
        if (!active && this.animTimerId >= 0) {
          clearInterval(this.animTimerId)
          this.animTimerId = -1
        }
      }, 24)
    }
  }

  private dispatchResult(res: GameMoveResult): void {
    this.triggerAnimations(res)
    this.onStateChanged(res.state, res)
  }

  private isFinished(): boolean {
    return this.gameState.won || this.gameState.giveUp || (this.gameState.completed && !this.gameState.canContinue)
  }

  @Builder
  private buildTopBar() {
    Row({ space: 6 }) {
      Button('←')
        .width(38)
        .height(38)
        .fontSize(18)
        .fontColor(this.palette.onSurface)
        .backgroundColor(this.palette.surfaceCard)
        .borderRadius(19)
        .onClick(() => { this.onBack() })

      Text(gameTypeLabel(this.gameState.type, this.lang))
        .fontSize(16)
        .fontWeight(FontWeight.Bold)
        .fontColor(this.palette.onSurface)
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .layoutWeight(1)
        .margin({ left: 4 })

      if (this.gameState.giveUp) {
        Button(this.gameState.showSolution ? t('我的', 'Mine', this.lang) : t('答案', 'Solution', this.lang))
          .height(34)
          .fontSize(12)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.palette.onPrimaryContainer)
          .backgroundColor(this.palette.primaryContainer)
          .borderRadius(999)
          .padding({ left: 10, right: 10 })
          .onClick(() => {
            const next = cloneState(this.gameState)
            next.showSolution = !next.showSolution
            this.onStateChanged(next, null)
          })
      }

      if (!this.isFinished()) {
        Button(this.gameState.paused ? '▶' : '❚❚')
          .width(36)
          .height(36)
          .fontSize(13)
          .fontColor(this.palette.onSurface)
          .backgroundColor(this.palette.surfaceCard)
          .borderRadius(18)
          .onClick(() => {
            const next = cloneState(this.gameState)
            next.paused = !next.paused
            this.onStateChanged(next, null)
          })
      }

      if (!this.gameState.won) {
        Button('↺')
          .width(36)
          .height(36)
          .fontSize(16)
          .fontColor(this.palette.onSurface)
          .backgroundColor(this.palette.surfaceCard)
          .borderRadius(18)
          .onClick(() => { this.showRestartConfirm = true })
      }

      Button('⋮')
        .width(36)
        .height(36)
        .fontSize(16)
        .fontColor(this.palette.onSurface)
        .backgroundColor(this.palette.surfaceCard)
        .borderRadius(18)
        .onClick(() => { this.showMoreMenu = true })
    }
    .width('100%')
    .height(44)
    .alignItems(VerticalAlign.Center)
  }

  @Builder
  private buildBoardStage() {
    Stack({ alignContent: Alignment.Center }) {
      CeramicBoard({
        slotId: 'game',
        boardSize: this.layout.boardSize,
        gridSize: this.gameState.size,
        sectionHeight: this.gameState.sectionHeight,
        sectionWidth: this.gameState.sectionWidth,
        renderVersion: this.stateVersion * 1000 + this.animTick + this.uiTick,
        selectedRow: this.gameState.selectedCell ? this.gameState.selectedCell.row : -1,
        selectedCol: this.gameState.selectedCell ? this.gameState.selectedCell.col : -1,
        highlightDigit: this.gameState.digitFirstNumber,
        positionLines: this.settings.positionLines,
        crossHighlight: this.settings.crossHighlight,
        highlightIdentical: this.settings.highlightIdentical,
        showNotes: this.gameState.showNotes,
        fontSizeMode: this.settings.boardFontSize,
        paused: this.gameState.paused,
        showSolution: this.gameState.showSolution,
        shimmerProgress: this.shimmerProgress,
        shakeProgress: this.shakeProgress,
        popProgress: this.popProgress,
        zoomable: this.gameState.size === 12,
        grid: this.gameState.grid,
        solvedValues: this.gameState.solvedValues,
        notes: this.gameState.notes,
        cages: this.gameState.cages,
        hintTarget: this.gameState.activeAdvancedHint ? this.gameState.activeAdvancedHint.targetCell : null,
        hintHelpCells: this.gameState.activeAdvancedHint ? this.gameState.activeAdvancedHint.helpCells : [],
        shimmerCells: this.shimmerCells,
        shimmerOrigin: this.shimmerOrigin,
        shakeCell: this.shakeCell,
        popCell: this.popCell,
        palette: this.palette,
        onCellTap: (r: number, c: number) => {
          this.dispatchResult(tapBoardCell(this.gameState, r, c, this.settings, false))
        },
        onCellLongPress: (r: number, c: number) => {
          this.dispatchResult(tapBoardCell(this.gameState, r, c, this.settings, true))
        }
      })

      if (this.gameState.paused && !this.isFinished()) {
        Column({ space: 12 }) {
          Text(t('游戏已暂停', 'Game Paused', this.lang))
            .fontSize(18)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.palette.onSurface)
          Button(t('▶ 继续解题', '▶ Resume', this.lang))
            .height(42)
            .padding({ left: 24, right: 24 })
            .fontColor(this.palette.onPrimary)
            .backgroundColor(this.palette.primary)
            .borderRadius(999)
            .onClick(() => {
              triggerHaptic('tap')
              const next = cloneState(this.gameState)
              next.paused = false
              this.onStateChanged(next, null)
            })
        }
        .width(this.layout.boardSize)
        .height(this.layout.boardSize)
        .justifyContent(FlexAlign.Center)
        .alignItems(HorizontalAlign.Center)
        .backgroundColor('#22000000')
        .borderRadius(18)
        .onClick(() => {
          triggerHaptic('tap')
          const next = cloneState(this.gameState)
          next.paused = false
          this.onStateChanged(next, null)
        })
      }

      if (this.confettiActive) {
        Canvas(this.confettiCtx)
          .width(this.confettiSide())
          .height(this.confettiSide())
          .hitTestBehavior(HitTestMode.None)
      }
    }
  }

  @Builder
  private buildControlsOrOutcome(controlsWidth: number, controlsHeight: number) {
    if (this.isFinished()) {
      // Complete Android-parity AfterGameStats card
      Column({ space: 10 }) {
        Row({ space: 8 }) {
          Text(this.gameState.won ? '🏆' : '🏳').fontSize(24)
          Column({ space: 2 }) {
            Text(
              this.gameState.won
                ? t('恭喜通关！', 'Puzzle Completed!', this.lang)
                : (this.settings.mistakesLimit && this.gameState.mistakes >= 3
                  ? t('已达错误上限', 'Mistakes Limit Reached', this.lang)
                  : t('已放弃本局', 'Game Ended', this.lang))
            )
              .fontSize(18)
              .fontWeight(FontWeight.Bold)
              .fontColor(this.gameState.won ? this.palette.primary : this.palette.error)
            Text(`${gameTypeLabel(this.gameState.type, this.lang)} · ${difficultyLabel(this.gameState.difficulty, this.lang)}`)
              .fontSize(12)
              .fontColor(this.palette.onSurfaceMuted)
          }
          .alignItems(HorizontalAlign.Start)
          .layoutWeight(1)
        }
        .width('100%')

        Row({ space: 8 }) {
          this.statBadge(t('本局用时', 'Time', this.lang), formatDurationSec(this.gameState.timerSec))
          this.statBadge(t('历史最佳', 'Best', this.lang), this.bestTimeSec !== null ? formatDurationSec(this.bestTimeSec) : '—')
          this.statBadge(t('历史平均', 'Average', this.lang), this.avgTimeSec !== null ? formatDurationSec(this.avgTimeSec) : '—')
        }
        .width('100%')

        Row({ space: 8 }) {
          this.statBadge(t('错误', 'Mistakes', this.lang), `${this.gameState.mistakes}`)
          this.statBadge(t('提示', 'Hints', this.lang), `${this.gameState.hintsUsed}`)
          this.statBadge(t('草稿', 'Notes', this.lang), `${this.gameState.notesTaken}`)
        }
        .width('100%')

        Row({ space: 8 }) {
          Button(t('返回首页', 'Home', this.lang))
            .layoutWeight(1)
            .height(42)
            .fontColor(this.palette.onSurface)
            .backgroundColor(this.palette.surfaceLow)
            .borderRadius(12)
            .onClick(() => { this.onBack() })
          if (!this.gameState.won) {
            Button(t('重新开始', 'Restart', this.lang))
              .layoutWeight(1)
              .height(42)
              .fontColor(this.palette.onPrimaryContainer)
              .backgroundColor(this.palette.primaryContainer)
              .borderRadius(12)
              .onClick(() => {
                const next = restartGame(this.gameState, this.settings)
                this.onStateChanged(next, null)
              })
          }
          Button(t('再来一局', 'New Game', this.lang))
            .layoutWeight(1)
            .height(42)
            .fontColor(this.palette.onPrimary)
            .backgroundColor(this.palette.primary)
            .borderRadius(12)
            .onClick(() => { this.onStartNewGame() })
        }
        .width('100%')
      }
      .width('100%')
      .padding(14)
      .backgroundColor(this.palette.surfaceCard)
      .borderRadius(16)
      .border({ width: 1, color: this.palette.outlineSoft })
    } else if (this.gameState.activeAdvancedHint) {
      // Advanced Hint interactive card with Settings shortcut
      Column({ space: 10 }) {
        Row({ space: 8 }) {
          Text(`✦ ${advancedHintTitle(this.gameState.activeAdvancedHint.kind, this.lang)}`)
            .fontSize(15)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.palette.primary)
            .layoutWeight(1)
          Text('⚙')
            .fontSize(16)
            .fontColor(this.palette.onSurfaceMuted)
            .padding(4)
            .onClick(() => { this.onOpenSettings('advancedHint') })
          Text('✕')
            .fontSize(16)
            .fontColor(this.palette.onSurfaceMuted)
            .padding(4)
            .onClick(() => {
              const next = cloneState(this.gameState)
              next.activeAdvancedHint = null
              this.onStateChanged(next, null)
            })
        }
        .width('100%')

        Text(advancedHintDescription(this.gameState.activeAdvancedHint, this.lang))
          .fontSize(13)
          .lineHeight(19)
          .fontColor(this.palette.onSurface)
          .width('100%')

        Row({ space: 10 }) {
          Button(t('关闭', 'Dismiss', this.lang))
            .layoutWeight(1)
            .height(40)
            .fontColor(this.palette.onSurface)
            .backgroundColor(this.palette.surfaceLow)
            .borderRadius(10)
            .onClick(() => {
              const next = cloneState(this.gameState)
              next.activeAdvancedHint = null
              this.onStateChanged(next, null)
            })
          Button(t('应用这一步', 'Apply', this.lang))
            .layoutWeight(1)
            .height(40)
            .fontColor(this.palette.onPrimary)
            .backgroundColor(this.palette.primary)
            .borderRadius(10)
            .onClick(() => {
              this.dispatchResult(applyActiveAdvancedHint(this.gameState, this.settings))
            })
        }
        .width('100%')
      }
      .width('100%')
      .padding(14)
      .backgroundColor(this.palette.surfaceCard)
      .borderRadius(16)
      .border({ width: 1.2, color: this.palette.primary })
    } else if (this.noAdvancedHintBanner) {
      Column({ space: 10 }) {
        Row() {
          Text(t('✦ 未找到可用的智能提示', '✦ No Smart Hint Available', this.lang))
            .fontSize(15)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.palette.onSurface)
          Blank()
          Text('✕')
            .fontSize(16)
            .fontColor(this.palette.onSurfaceMuted)
            .padding(4)
            .onClick(() => { this.noAdvancedHintBanner = false })
        }
        .width('100%')
        Text(t(
          '当前局面暂无符合已启用技巧（错误检查 / 唯余一格 / 唯一候选数 / 隐性唯一数）的直接步骤。你可以打开智能提示设置或使用普通提示。',
          'No enabled logical technique applies to the current board. Adjust Advanced Hint settings or use a regular hint.',
          this.lang
        ))
          .fontSize(13)
          .lineHeight(19)
          .fontColor(this.palette.onSurfaceMuted)
          .width('100%')
        Row({ space: 10 }) {
          Button(t('智能提示设置', 'Hint Settings', this.lang))
            .layoutWeight(1).height(38).fontColor(this.palette.onPrimaryContainer).backgroundColor(this.palette.primaryContainer).borderRadius(10)
            .onClick(() => {
              this.noAdvancedHintBanner = false
              this.onOpenSettings('advancedHint')
            })
          Button(t('知道了', 'Close', this.lang))
            .layoutWeight(1).height(38).fontColor(this.palette.onSurface).backgroundColor(this.palette.surfaceLow).borderRadius(10)
            .onClick(() => { this.noAdvancedHintBanner = false })
        }
        .width('100%')
      }
      .width('100%')
      .padding(14)
      .backgroundColor(this.palette.surfaceCard)
      .borderRadius(16)
      .border({ width: 1, color: this.palette.outlineSoft })
    } else {
      GameBottomControls({
        gridSize: this.gameState.size,
        columns: computeKeyboardColumns(this.gameState.size, this.layout.gameLayout, controlsHeight),
        keycapHeight: this.layout.keycapHeight,
        toolbarHeight: this.layout.toolbarHeight,
        activeDigit: this.gameState.digitFirstNumber,
        notesMode: this.gameState.notesMode,
        eraseMode: this.gameState.eraseMode,
        showRemaining: this.settings.remainingUses,
        disableHints: this.settings.disableHints,
        advancedHintEnabled: this.settings.advancedHint.enabled,
        funToolbarAbove: this.settings.funKeyboardOverNumbers,
        canUndo: this.gameState.historyIndex > 0,
        canRedo: this.gameState.historyIndex < this.gameState.history.length - 1,
        lang: this.lang,
        remainingCounts: remainingDigitCounts(this.gameState.grid, this.gameState.size),
        palette: this.palette,
        onDigitTap: (d: number) => {
          this.dispatchResult(tapNumberKey(this.gameState, d, this.settings, false))
        },
        onDigitLongPress: (d: number) => {
          this.dispatchResult(tapNumberKey(this.gameState, d, this.settings, true))
        },
        onUndo: () => {
          this.dispatchResult(undoMove(this.gameState, this.settings))
        },
        onOpenUndoMenu: () => { this.showUndoMenu = true },
        onHint: () => {
          this.dispatchResult(useRegularHint(this.gameState, this.settings))
        },
        onToggleNotes: () => {
          const next = cloneState(this.gameState)
          next.notesMode = !next.notesMode
          next.eraseMode = false
          this.onStateChanged(next, null)
        },
        onOpenNotesMenu: () => { this.showNotesMenu = true },
        onErase: () => {
          this.dispatchResult(tapEraseToolbar(this.gameState, this.settings, false))
        },
        onEraseLongPress: () => {
          this.dispatchResult(tapEraseToolbar(this.gameState, this.settings, true))
        },
        onSmartHint: () => {
          triggerHaptic('tap')
          const next = requestAdvancedHint(this.gameState, this.settings)
          if (!next.activeAdvancedHint) {
            this.noAdvancedHintBanner = true
          } else {
            this.noAdvancedHintBanner = false
            this.onStateChanged(next, null)
          }
        }
      })
        .width(controlsWidth > 0 ? '100%' : '100%')
    }
  }

  @Builder
  private statBadge(label: string, value: string) {
    Column({ space: 2 }) {
      Text(value)
        .fontSize(16)
        .fontWeight(FontWeight.Bold)
        .fontColor(this.palette.onSurface)
        .fontFeature('"tnum" 1')
      Text(label)
        .fontSize(11)
        .fontColor(this.palette.onSurfaceMuted)
    }
    .layoutWeight(1)
    .padding(10)
    .backgroundColor(this.palette.surfaceLow)
    .borderRadius(12)
    .alignItems(HorizontalAlign.Center)
  }

  @Builder
  private buildOverlays() {
    if (this.showMoreMenu) {
      Stack({ alignContent: Alignment.Bottom }) {
        Column().width('100%').height('100%').backgroundColor('#66000000').onClick(() => { this.showMoreMenu = false })
        Column({ space: 8 }) {
          if (!this.isFinished()) {
            this.sheetAction(t('放弃本局', 'Give Up', this.lang), true, () => {
              this.showMoreMenu = false
              this.showGiveUpConfirm = true
            })
          }
          this.sheetAction(t('复制棋盘字符串', 'Export Board String', this.lang), false, () => {
            this.showMoreMenu = false
            this.onCopyBoardString(encodeGridToString(this.gameState.grid, '.', true))
          })
          this.sheetAction(t('游戏设置', 'Settings', this.lang), false, () => {
            this.showMoreMenu = false
            this.onOpenSettings()
          })
        }
        .width('100%')
        .constraintSize({ maxWidth: 460 })
        .padding(18)
        .backgroundColor(this.palette.surfaceCard)
        .borderRadius({ topLeft: 20, topRight: 20 })
      }
      .width('100%')
      .height('100%')
    }

    if (this.showNotesMenu) {
      Stack({ alignContent: Alignment.Bottom }) {
        Column().width('100%').height('100%').backgroundColor('#66000000').onClick(() => { this.showNotesMenu = false })
        Column({ space: 8 }) {
          Text(t('草稿选项', 'Notes Options', this.lang))
            .fontSize(16)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.palette.onSurface)
            .width('100%')
            .margin({ bottom: 4 })
          this.sheetAction(t('自动计算所有候选数', 'Compute All Notes', this.lang), false, () => {
            this.showNotesMenu = false
            this.onStateChanged(computeNotesForState(this.gameState), null)
          })
          this.sheetAction(t('清除所有草稿', 'Clear All Notes', this.lang), true, () => {
            this.showNotesMenu = false
            this.onStateChanged(clearNotesForState(this.gameState), null)
          })
          this.sheetAction(
            this.gameState.showNotes ? t('隐藏草稿显示', 'Hide Notes', this.lang) : t('显示草稿', 'Show Notes', this.lang),
            false,
            () => {
              this.showNotesMenu = false
              const next = cloneState(this.gameState)
              next.showNotes = !next.showNotes
              this.onStateChanged(next, null)
            }
          )
        }
        .width('100%')
        .constraintSize({ maxWidth: 460 })
        .padding(18)
        .backgroundColor(this.palette.surfaceCard)
        .borderRadius({ topLeft: 20, topRight: 20 })
      }
      .width('100%')
      .height('100%')
    }

    if (this.showUndoMenu) {
      Stack({ alignContent: Alignment.Bottom }) {
        Column().width('100%').height('100%').backgroundColor('#66000000').onClick(() => { this.showUndoMenu = false })
        Column({ space: 8 }) {
          this.sheetAction(t('撤销一步 (Undo)', 'Undo', this.lang), false, () => {
            this.showUndoMenu = false
            this.dispatchResult(undoMove(this.gameState, this.settings))
          })
          this.sheetAction(t('重做一步 (Redo)', 'Redo', this.lang), false, () => {
            this.showUndoMenu = false
            this.dispatchResult(redoMove(this.gameState, this.settings))
          })
        }
        .width('100%')
        .constraintSize({ maxWidth: 460 })
        .padding(18)
        .backgroundColor(this.palette.surfaceCard)
        .borderRadius({ topLeft: 20, topRight: 20 })
      }
      .width('100%')
      .height('100%')
    }

    if (this.showGiveUpConfirm || this.showRestartConfirm) {
      Stack({ alignContent: Alignment.Center }) {
        Column().width('100%').height('100%').backgroundColor('#66000000').onClick(() => {
          this.showGiveUpConfirm = false
          this.showRestartConfirm = false
        })
        Column({ space: 14 }) {
          Text(
            this.showGiveUpConfirm
              ? t('确认放弃本局？', 'Give up this game?', this.lang)
              : t('确认重新开始？', 'Restart this puzzle?', this.lang)
          )
            .fontSize(17)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.palette.onSurface)
          Text(
            this.showGiveUpConfirm
              ? t('放弃后可查看答案，也可随时重新开始挑战。', 'You can inspect the solution or restart afterwards.', this.lang)
              : t('将清空已填入的数字和草稿。', 'All entered digits and notes will be cleared.', this.lang)
          )
            .fontSize(14)
            .fontColor(this.palette.onSurfaceMuted)
          Row({ space: 10 }) {
            Button(t('取消', 'Cancel', this.lang))
              .layoutWeight(1)
              .height(40)
              .fontColor(this.palette.onSurface)
              .backgroundColor(this.palette.surfaceLow)
              .borderRadius(10)
              .onClick(() => {
                this.showGiveUpConfirm = false
                this.showRestartConfirm = false
              })
            Button(t('确定', 'Confirm', this.lang))
              .layoutWeight(1)
              .height(40)
              .fontColor('#FFFFFF')
              .backgroundColor(this.showGiveUpConfirm ? this.palette.error : this.palette.primary)
              .borderRadius(10)
              .onClick(() => {
                if (this.showGiveUpConfirm) {
                  this.showGiveUpConfirm = false
                  this.onStateChanged(giveUpGame(this.gameState), null)
                } else {
                  this.showRestartConfirm = false
                  this.onStateChanged(restartGame(this.gameState, this.settings), null)
                }
              })
          }
          .width('100%')
        }
        .width('84%')
        .constraintSize({ maxWidth: 360 })
        .padding(20)
        .backgroundColor(this.palette.surfaceCard)
        .borderRadius(16)
      }
      .width('100%')
      .height('100%')
    }

    if (this.settings.firstGame) {
      Stack({ alignContent: Alignment.Center }) {
        Column().width('100%').height('100%').backgroundColor('#66000000')
        Column({ space: 12 }) {
          Text(t('操作小贴士', 'Quick Controls Guide', this.lang))
            .fontSize(18)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.palette.onSurface)
          Text(t(
            '• 默认「先选数字」：点选数字键后轻触空格即可填入，长按空格可直接记草稿。\n• 长按「草稿」可一键自动计算候选数；长按「撤销」可重做；长按「擦除」可切换连续擦除模式。\n• 12×12 棋盘支持双指缩放与拖动。',
            '• Digit-first is default: pick a number then tap cells to fill, or long-press a cell for notes.\n• Long-press Notes to auto-compute candidates, Undo for Redo, and Erase for sticky erase mode.\n• Pinch to zoom & pan on 12×12 boards.',
            this.lang
          ))
            .fontSize(14)
            .lineHeight(21)
            .fontColor(this.palette.onSurfaceMuted)
          Button(t('知道了', 'Got it', this.lang))
            .width('100%')
            .height(44)
            .fontColor(this.palette.onPrimary)
            .backgroundColor(this.palette.primary)
            .borderRadius(12)
            .onClick(() => { this.onDismissFirstGame() })
        }
        .width('86%')
        .constraintSize({ maxWidth: 400 })
        .padding(20)
        .backgroundColor(this.palette.surfaceCard)
        .borderRadius(18)
      }
      .width('100%')
      .height('100%')
    }
  }

  @Builder
  private sheetAction(label: string, danger: boolean, action: () => void) {
    Button(label)
      .width('100%')
      .height(44)
      .fontSize(15)
      .fontWeight(FontWeight.Medium)
      .fontColor(danger ? this.palette.error : this.palette.onSurface)
      .backgroundColor(this.palette.surfaceLow)
      .borderRadius(12)
      .onClick(action)
  }

  build() {
    Stack() {
      if (this.layout.gameLayout === 'tabletop-vertical') {
        // Half-folded foldable tabletop layout: Board & top bar above horizontal hinge, Controls below hinge
        Column() {
          Column({ space: 6 }) {
            this.buildTopBar()
            Column() {
              this.buildBoardStage()
            }
            .layoutWeight(1)
            .justifyContent(FlexAlign.Center)
            .alignItems(HorizontalAlign.Center)
          }
          .width('100%')
          .height(this.layout.topPaneHeight)
          .padding({ left: this.layout.pagePaddingH, right: this.layout.pagePaddingH })

          // Physical hinge clearance
          Row().width('100%').height(this.layout.hingeGapY)

          Column({ space: 8 }) {
            GameStatusHud({
              difficulty: this.gameState.difficulty,
              timerSec: this.gameState.timerSec,
              showTimer: this.settings.showTimer,
              mistakes: this.gameState.mistakes,
              showMistakesLimit: this.settings.mistakesLimit && this.settings.mistakesMethod !== MistakesMethod.Off,
              progressRatio: boardProgressRatio(this.gameState.grid),
              compact: true,
              lang: this.lang,
              palette: this.palette
            })
            GameModeStatusSlot({
              notesMode: this.gameState.notesMode,
              eraseMode: this.gameState.eraseMode,
              lang: this.lang,
              palette: this.palette
            })
            this.buildControlsOrOutcome(this.layout.leftPaneWidth, this.layout.bottomPaneHeight)
          }
          .width('100%')
          .height(this.layout.bottomPaneHeight)
          .padding({ left: this.layout.pagePaddingH, right: this.layout.pagePaddingH, top: 8, bottom: 8 })
          .justifyContent(FlexAlign.Center)
        }
        .width('100%')
        .height('100%')
      } else if (this.layout.gameLayout === 'split-horizontal') {
        // Wide Foldable (Pura X Max 1.4:1 / unfolded dual-pane) & Tablet Landscape: Zero-scroll side-by-side
        Column({ space: 6 }) {
          this.buildTopBar()
          Row() {
            Column() {
              this.buildBoardStage()
            }
            .width(this.layout.leftPaneWidth)
            .height('100%')
            .justifyContent(FlexAlign.Center)
            .alignItems(HorizontalAlign.Center)

            Row().width(this.layout.hingeGapX)

            Column({ space: 10 }) {
              GameStatusHud({
                difficulty: this.gameState.difficulty,
                timerSec: this.gameState.timerSec,
                showTimer: this.settings.showTimer,
                mistakes: this.gameState.mistakes,
                showMistakesLimit: this.settings.mistakesLimit && this.settings.mistakesMethod !== MistakesMethod.Off,
                progressRatio: boardProgressRatio(this.gameState.grid),
                compact: this.layout.compactHud,
                lang: this.lang,
                palette: this.palette
              })
              GameModeStatusSlot({
                notesMode: this.gameState.notesMode,
                eraseMode: this.gameState.eraseMode,
                lang: this.lang,
                palette: this.palette
              })
              this.buildControlsOrOutcome(this.layout.rightPaneWidth, this.layout.topPaneHeight - 160)
            }
            .width(this.layout.rightPaneWidth)
            .height('100%')
            .justifyContent(FlexAlign.Center)
          }
          .width('100%')
          .layoutWeight(1)
        }
        .width('100%')
        .height('100%')
        .padding({ left: this.layout.pagePaddingH, right: this.layout.pagePaddingH, bottom: 8 })
      } else {
        // Straight Phone & Portrait Tablet: Zero-scroll vertical game stage
        Column({ space: 6 }) {
          this.buildTopBar()
          GameStatusHud({
            difficulty: this.gameState.difficulty,
            timerSec: this.gameState.timerSec,
            showTimer: this.settings.showTimer,
            mistakes: this.gameState.mistakes,
            showMistakesLimit: this.settings.mistakesLimit && this.settings.mistakesMethod !== MistakesMethod.Off,
            progressRatio: boardProgressRatio(this.gameState.grid),
            compact: this.layout.compactHud,
            lang: this.lang,
            palette: this.palette
          })
          Column() {
            this.buildBoardStage()
          }
          .width('100%')
          .layoutWeight(1)
          .justifyContent(FlexAlign.Center)
          .alignItems(HorizontalAlign.Center)

          GameModeStatusSlot({
            notesMode: this.gameState.notesMode,
            eraseMode: this.gameState.eraseMode,
            lang: this.lang,
            palette: this.palette
          })
          Column() {
            this.buildControlsOrOutcome(this.layout.contentMaxWidth, 240)
          }
          .width('100%')
          .constraintSize({ maxWidth: 520 })
        }
        .width('100%')
        .height('100%')
        .alignItems(HorizontalAlign.Center)
        .padding({ left: this.layout.pagePaddingH, right: this.layout.pagePaddingH, bottom: 10 })
      }

      this.buildOverlays()
    }
    .width('100%')
    .height('100%')
  }
}
