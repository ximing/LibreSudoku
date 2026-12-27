import { digitToChar } from '../core/Codec'
import { formatDurationSec, remainingDigitCounts } from '../core/GameEngine'
import { GameDifficulty, MISTAKE_LIMIT_COUNT, difficultyStars } from '../core/Types'
import { ResolvedLang, difficultyLabel, t } from '../i18n/Strings'
import { ThemePalette } from '../theme/Palette'
import { sharedUi } from '../ui/LiveModel'

/**
 * Game Status HUD: difficulty stars pill, 3-heart life indicator (when mistake limit is enabled),
 * tabular timer pill, and sleek completion progress bar.
 */
@Component
export struct GameStatusHud {
  @Prop difficulty: GameDifficulty = GameDifficulty.Moderate
  @Prop timerSec: number = 0
  @Prop showTimer: boolean = true
  @Prop @Watch('onMistakesChanged') mistakes: number = 0
  @Prop showMistakesLimit: boolean = false
  @Prop progressRatio: number = 0
  @Prop compact: boolean = false
  @Prop lang: ResolvedLang = 'zh'
  @StorageProp('uiTick') @Watch('onUiTick') uiTick: number = 0
  palette!: ThemePalette

  @State private lostHeartIdx: number = -1
  @State private heartShakeX: number = 0
  @State private heartPulse: number = 1.0
  private prevMistakes: number = 0
  private heartTimerId: number = -1

  aboutToAppear(): void {
    this.prevMistakes = this.mistakes
    this.onUiTick()
  }

  private onUiTick(): void {
    if (this.uiTick <= 0) return
    this.palette = sharedUi.palette
  }

  aboutToDisappear(): void {
    if (this.heartTimerId >= 0) {
      clearInterval(this.heartTimerId)
      this.heartTimerId = -1
    }
  }

  private onMistakesChanged(): void {
    if (this.mistakes > this.prevMistakes) {
      const lostIdx = Math.max(0, MISTAKE_LIMIT_COUNT - this.mistakes)
      this.lostHeartIdx = lostIdx
      let step = 0
      if (this.heartTimerId >= 0) clearInterval(this.heartTimerId)
      this.heartTimerId = setInterval(() => {
        step++
        const progress = step / 10
        if (progress >= 1) {
          this.heartShakeX = 0
          this.heartPulse = 1.0
          this.lostHeartIdx = -1
          clearInterval(this.heartTimerId)
          this.heartTimerId = -1
        } else {
          this.heartShakeX = Math.sin(progress * Math.PI * 6) * (1 - progress) * 7
          this.heartPulse = 1.0 + Math.sin(progress * Math.PI) * 0.24
        }
      }, 24)
    }
    this.prevMistakes = this.mistakes
  }

  private starString(): string {
    const count = difficultyStars(this.difficulty)
    if (count <= 0) return ''
    let s = ''
    for (let i = 0; i < count; i++) s += '★'
    return s
  }

  build() {
    Column({ space: this.compact ? 6 : 8 }) {
      Row() {
        // Difficulty pill
        Row({ space: 5 }) {
          Text(difficultyLabel(this.difficulty, this.lang))
            .fontSize(this.compact ? 12 : 13)
            .fontWeight(FontWeight.Medium)
            .fontColor(this.palette.onPrimaryContainer)
          if (this.starString().length > 0) {
            Text(this.starString())
              .fontSize(11)
              .fontColor(this.palette.primary)
          }
        }
        .padding({ left: 10, right: 10, top: 5, bottom: 5 })
        .backgroundColor(this.palette.primaryContainer)
        .borderRadius(999)

        Blank()

        // 3-Heart mistake limit indicator
        if (this.showMistakesLimit) {
          Row({ space: 4 }) {
            ForEach([0, 1, 2], (idx: number) => {
              Text(idx < (MISTAKE_LIMIT_COUNT - this.mistakes) ? '♥' : '♡')
                .fontSize(this.compact ? 15 : 17)
                .fontColor(
                  idx < (MISTAKE_LIMIT_COUNT - this.mistakes)
                    ? this.palette.error
                    : this.palette.outline
                )
                .translate({ x: this.lostHeartIdx === idx ? this.heartShakeX : 0 })
                .scale({
                  x: this.lostHeartIdx === idx ? this.heartPulse : 1.0,
                  y: this.lostHeartIdx === idx ? this.heartPulse : 1.0
                })
            }, (idx: number) => `heart_${idx}`)
          }
          .padding({ left: 8, right: 8, top: 4, bottom: 4 })
          .backgroundColor(this.palette.surfaceLow)
          .borderRadius(999)
          .margin({ right: 8 })
        }

        // Timer pill
        if (this.showTimer) {
          Row({ space: 4 }) {
            Text('⏱')
              .fontSize(12)
            Text(formatDurationSec(this.timerSec))
              .fontSize(this.compact ? 13 : 14)
              .fontWeight(FontWeight.Medium)
              .fontColor(this.palette.onSurface)
              .fontFeature('"tnum" 1')
          }
          .padding({ left: 10, right: 10, top: 5, bottom: 5 })
          .backgroundColor(this.palette.surfaceCard)
          .borderRadius(999)
          .border({ width: 1, color: this.palette.outlineSoft })
        }
      }
      .width('100%')
      .alignItems(VerticalAlign.Center)

      // 5vp progress bar
      Stack({ alignContent: Alignment.Start }) {
        Row()
          .width('100%')
          .height(5)
          .backgroundColor(this.palette.surfaceHigh)
          .borderRadius(999)
        Row()
          .width(`${Math.round(Math.max(0, Math.min(1, this.progressRatio)) * 100)}%`)
          .height(5)
          .backgroundColor(this.palette.primary)
          .borderRadius(999)
      }
      .width('100%')
      .height(5)
    }
    .width('100%')
  }
}

/**
 * Fixed-height mode status slot so toggling Draft or Erase never shifts the board.
 */
@Component
export struct GameModeStatusSlot {
  @Prop notesMode: boolean = false
  @Prop eraseMode: boolean = false
  @Prop lang: ResolvedLang = 'zh'
  @StorageProp('uiTick') @Watch('onUiTick') uiTick: number = 0
  palette!: ThemePalette

  aboutToAppear(): void {
    this.onUiTick()
  }

  private onUiTick(): void {
    if (this.uiTick <= 0) return
    this.palette = sharedUi.palette
  }

  build() {
    Row() {
      if (this.eraseMode) {
        Text(t('橡皮擦模式 · 点击格子清除', 'Erase mode · Tap cells to clear', this.lang))
          .fontSize(12)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.palette.onErrorContainer)
          .padding({ left: 12, right: 12, top: 4, bottom: 4 })
          .backgroundColor(this.palette.errorContainer)
          .borderRadius(999)
      } else if (this.notesMode) {
        Text(t('草稿模式 · 输入候选数（长按菜单）', 'Draft mode · Enter notes (long-press menu)', this.lang))
          .fontSize(12)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.palette.onSecondaryContainer)
          .padding({ left: 12, right: 12, top: 4, bottom: 4 })
          .backgroundColor(this.palette.secondaryContainer)
          .borderRadius(999)
      }
    }
    .width('100%')
    .height(28)
    .justifyContent(FlexAlign.Center)
    .alignItems(VerticalAlign.Center)
  }
}

/**
 * Sculpted 3D Tactile Number Keyboard + Game Action Toolbar.
 */
@Component
export struct GameBottomControls {
  @Prop gridSize: number = 9
  @Prop columns: number = 9
  @Prop keycapHeight: number = 52
  @Prop toolbarHeight: number = 48
  @Prop activeDigit: number = 0
  @Prop notesMode: boolean = false
  @Prop eraseMode: boolean = false
  @Prop showRemaining: boolean = true
  @Prop disableHints: boolean = false
  @Prop advancedHintEnabled: boolean = false
  @Prop funToolbarAbove: boolean = false
  @Prop canUndo: boolean = false
  @Prop canRedo: boolean = false
  @Prop lang: ResolvedLang = 'zh'
  @StorageProp('uiTick') @Watch('onUiTick') uiTick: number = 0
  remainingCounts: number[] = []
  palette!: ThemePalette

  onDigitTap: (digit: number) => void = () => {}
  onDigitLongPress: (digit: number) => void = () => {}
  onUndo: () => void = () => {}
  onOpenUndoMenu: () => void = () => {}
  onHint: () => void = () => {}
  onToggleNotes: () => void = () => {}
  onOpenNotesMenu: () => void = () => {}
  onErase: () => void = () => {}
  onEraseLongPress: () => void = () => {}
  onSmartHint: () => void = () => {}

  aboutToAppear(): void {
    this.onUiTick()
  }

  private onUiTick(): void {
    if (this.uiTick <= 0) return
    this.palette = sharedUi.palette
    const game = sharedUi.game
    if (game) this.remainingCounts = remainingDigitCounts(game.grid, game.size)
  }

  private digitList(): number[] {
    const out: number[] = []
    for (let d = 1; d <= this.gridSize; d++) out.push(d)
    return out
  }

  private digitRows(): number[][] {
    const all = this.digitList()
    const cols = Math.max(1, this.columns)
    const rows: number[][] = []
    for (let i = 0; i < all.length; i += cols) {
      rows.push(all.slice(i, i + cols))
    }
    return rows
  }

  private remainingOf(digit: number): number {
    if (digit < this.remainingCounts.length) return this.remainingCounts[digit]
    return this.gridSize
  }

  @Builder
  private buildKeycap(digit: number) {
    Column() {
      Column({ space: 1 }) {
        Text(digitToChar(digit, true))
          .fontSize(this.keycapHeight <= 46 ? 18 : 21)
          .fontWeight(FontWeight.Bold)
          .fontColor(
            this.activeDigit === digit
              ? this.palette.onPrimary
              : (this.notesMode ? this.palette.secondary : this.palette.onSurface)
          )
        if (this.showRemaining) {
          Text(`${Math.max(0, this.remainingOf(digit))}`)
            .fontSize(10)
            .fontWeight(FontWeight.Medium)
            .fontColor(
              this.activeDigit === digit
                ? this.palette.onPrimary
                : this.palette.onSurfaceMuted
            )
            .fontFeature('"tnum" 1')
        }
      }
      .width('100%')
      .height(this.keycapHeight - 3)
      .justifyContent(FlexAlign.Center)
      .alignItems(HorizontalAlign.Center)
      .backgroundColor(
        this.activeDigit === digit
          ? (this.notesMode ? this.palette.secondary : this.palette.keycapActiveFace)
          : this.palette.keycapFace
      )
      .borderRadius(12)
      .border({
        width: 1,
        color: this.activeDigit === digit
          ? this.palette.primary
          : this.palette.outlineSoft
      })
    }
    .layoutWeight(1)
    .height(this.keycapHeight)
    .padding({ bottom: 3 })
    .backgroundColor(
      this.activeDigit === digit
        ? this.palette.keycapActiveLip
        : this.palette.keycapLip
    )
    .borderRadius(13)
    .opacity(this.showRemaining && this.remainingOf(digit) <= 0 && this.activeDigit !== digit ? 0.22 : 1.0)
    .enabled(!(this.showRemaining && this.remainingOf(digit) <= 0 && this.activeDigit !== digit))
    .gesture(
      GestureGroup(
        GestureMode.Exclusive,
        LongPressGesture({ duration: 350 }).onAction(() => {
          this.onDigitLongPress(digit)
        }),
        TapGesture().onAction(() => {
          this.onDigitTap(digit)
        })
      )
    )
  }

  @Builder
  private buildToolButton(
    icon: string,
    label: string,
    active: boolean,
    hasSubmenu: boolean,
    disabled: boolean,
    onTap: () => void,
    onLong: (() => void) | null
  ) {
    Stack({ alignContent: Alignment.TopEnd }) {
      Column() {
        Column({ space: 2 }) {
          Text(icon)
            .fontSize(15)
            .fontColor(active ? this.palette.onPrimary : this.palette.onSurface)
          Text(label)
            .fontSize(10)
            .fontWeight(FontWeight.Medium)
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
            .fontColor(active ? this.palette.onPrimary : this.palette.onSurfaceMuted)
        }
        .width('100%')
        .height(this.toolbarHeight - 3)
        .justifyContent(FlexAlign.Center)
        .alignItems(HorizontalAlign.Center)
        .backgroundColor(active ? this.palette.primary : this.palette.keycapFace)
        .borderRadius(13)
        .border({ width: 1, color: active ? this.palette.primary : this.palette.outlineSoft })
      }
      .width('100%')
      .height(this.toolbarHeight)
      .padding({ bottom: 3 })
      .backgroundColor(active ? this.palette.keycapActiveLip : this.palette.keycapLip)
      .borderRadius(14)

      if (hasSubmenu) {
        Row()
          .width(5)
          .height(5)
          .borderRadius(2.5)
          .backgroundColor(active ? this.palette.onPrimary : this.palette.primary)
          .margin({ top: 6, right: 6 })
      }
    }
    .layoutWeight(1)
    .opacity(disabled ? 0.4 : 1.0)
    .enabled(!disabled)
    .gesture(
      GestureGroup(
        GestureMode.Exclusive,
        LongPressGesture({ duration: 350 }).onAction(() => {
          if (onLong) onLong()
        }),
        TapGesture().onAction(() => {
          onTap()
        })
      )
    )
  }

  @Builder
  private buildKeypadSection() {
    Column({ space: 6 }) {
      ForEach(this.digitRows(), (row: number[], rIdx: number) => {
        Row({ space: 5 }) {
          ForEach(row, (d: number) => {
            this.buildKeycap(d)
          }, (d: number) => `key_${d}`)
        }
        .width('100%')
      }, (_row: number[], rIdx: number) => `krow_${rIdx}_${this.columns}_${this.gridSize}`)
    }
    .width('100%')
  }

  @Builder
  private buildToolbarSection() {
    Row({ space: 6 }) {
      this.buildToolButton(
        '↶',
        t('撤销', 'Undo', this.lang),
        false,
        true,
        !this.canUndo && !this.canRedo,
        () => { this.onUndo() },
        () => { this.onOpenUndoMenu() }
      )
      if (!this.disableHints) {
        this.buildToolButton(
          '💡',
          t('提示', 'Hint', this.lang),
          false,
          false,
          false,
          () => { this.onHint() },
          null
        )
      }
      this.buildToolButton(
        '✎',
        t('草稿', 'Notes', this.lang),
        this.notesMode,
        true,
        false,
        () => { this.onToggleNotes() },
        () => { this.onOpenNotesMenu() }
      )
      this.buildToolButton(
        '⌫',
        t('擦除', 'Erase', this.lang),
        this.eraseMode,
        false,
        false,
        () => { this.onErase() },
        () => { this.onEraseLongPress() }
      )
      if (this.advancedHintEnabled) {
        this.buildToolButton(
          '✦',
          t('智解', 'Smart', this.lang),
          false,
          false,
          false,
          () => { this.onSmartHint() },
          null
        )
      }
    }
    .width('100%')
  }

  build() {
    Column({ space: 8 }) {
      if (this.funToolbarAbove) {
        this.buildToolbarSection()
        this.buildKeypadSection()
      } else {
        this.buildKeypadSection()
        this.buildToolbarSection()
      }
    }
    .width('100%')
  }
}
