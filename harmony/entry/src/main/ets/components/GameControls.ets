import { HUD_HEIGHT, MODE_HEIGHT, KEY_ROW_GAP, TOOL_GAP } from '../core/Viewport'
import { digitToChar } from '../core/Codec'
import { formatDurationSec } from '../core/GameEngine'
import { GameDifficulty, MISTAKE_LIMIT_COUNT } from '../core/Types'
import { ResolvedLang, difficultyLabel, t } from '../i18n/Strings'
import { ThemePalette } from '../theme/Palette'
import { sharedUi } from '../ui/LiveModel'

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
  @Prop palette: ThemePalette = sharedUi.palette

  @State private lostHeartIdx: number = -1
  @State private heartShakeX: number = 0
  @State private heartPulse: number = 1.0
  private prevMistakes: number = 0
  private heartTimerId: number = -1

  aboutToAppear(): void {
    this.prevMistakes = this.mistakes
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

  build() {
    Column({ space: 4 }) {
      Row({ space: 8 }) {
        Text(difficultyLabel(this.difficulty, this.lang))
          .fontSize(15).minFontSize(11).maxFontSize(15).maxLines(1)
          .fontWeight(FontWeight.Medium).fontColor(this.palette.onSurface).layoutWeight(1)
        if (this.showMistakesLimit) {
          Row({ space: 3 }) {
            ForEach([0, 1, 2], (idx: number) => {
              SymbolGlyph(idx < MISTAKE_LIMIT_COUNT - this.mistakes ? $r('sys.symbol.heart_fill') : $r('sys.symbol.heart'))
                .fontSize(this.compact ? 14 : 17)
                .fontColor([idx < MISTAKE_LIMIT_COUNT - this.mistakes ? this.palette.error : this.palette.outline])
                .translate({ x: this.lostHeartIdx === idx ? this.heartShakeX : 0 })
                .scale({
                  x: this.lostHeartIdx === idx ? this.heartPulse : 1.0,
                  y: this.lostHeartIdx === idx ? this.heartPulse : 1.0
                })
            }, (idx: number) => String(idx))
          }
          .accessibilityGroup(true)
          .accessibilityText(t(`已错 ${this.mistakes} 次，上限 3 次`, `${this.mistakes} of 3 mistakes`, this.lang))
        }
        if (this.showTimer) {
          Row({ space: 5 }) {
            SymbolGlyph($r('sys.symbol.timer')).fontSize(16).fontColor([this.palette.onSurfaceMuted])
            Text(formatDurationSec(this.timerSec))
              .fontSize(this.compact ? 14 : 16).maxFontScale(1.1).fontWeight(FontWeight.Medium)
              .fontColor(this.palette.onSurface).fontFeature('"tnum" 1')
          }
        }
      }.width('100%').height(28).alignItems(VerticalAlign.Center)
      Progress({ value: this.progressRatio * 100, total: 100, type: ProgressType.Linear })
        .color(this.palette.primary).backgroundColor(this.palette.surfaceHigh).width('100%').height(4)
    }
    .width('100%').height(HUD_HEIGHT)
  }
}

@Component
export struct GameModeStatusSlot {
  @Prop notesMode: boolean = false
  @Prop eraseMode: boolean = false
  @Prop digitFirst: boolean = false
  @Prop activeDigit: number = 0
  @Prop lang: ResolvedLang = 'zh'
  @Prop palette: ThemePalette = sharedUi.palette

  private status(): string {
    if (this.eraseMode) return t('连续擦除 · 轻触格子清除', 'Erase mode · Tap cells to clear', this.lang)
    if (this.notesMode) return t('草稿模式 · 长按草稿查看更多', 'Notes · Hold Notes for options', this.lang)
    if (this.activeDigit > 0) {
      const d = digitToChar(this.activeDigit, true)
      return t(`轻触空格填入 ${d}`, `Tap an empty cell to place ${d}`, this.lang)
    }
    return this.digitFirst ? t('先选数字，再点空格', 'Pick a number, then tap a cell', this.lang) :
      t('先点空格，再选数字', 'Tap a cell, then pick a number', this.lang)
  }

  build() {
    Text(this.status())
      .fontSize(13).minFontSize(10).maxFontSize(13).maxLines(1)
      .fontColor(this.eraseMode ? this.palette.error :
        (this.notesMode || this.activeDigit > 0 ? this.palette.primary : this.palette.onSurfaceMuted))
      .width('100%').height(MODE_HEIGHT).textAlign(TextAlign.Center)
  }
}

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
  @Prop panelWidth: number = 320
  @Prop remainingCounts: number[] = []
  @Prop palette: ThemePalette = sharedUi.palette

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
      Text(digitToChar(digit, true))
        .fontSize(this.keycapHeight < 48 ? 19 : (this.keycapHeight >= 60 ? 28 : 23)).maxFontScale(1)
        .fontWeight(FontWeight.Medium)
        .fontColor(this.activeDigit === digit ? this.palette.onPrimary :
          (this.notesMode ? this.palette.secondary : this.palette.primary))
      if (this.showRemaining) {
        Text(String(Math.max(0, this.remainingOf(digit))))
          .fontSize(11).maxFontScale(1).fontFeature('"tnum" 1')
          .fontColor(this.activeDigit === digit ? this.palette.onPrimary : this.palette.onSurfaceMuted)
      }
    }
    .layoutWeight(1).height(this.keycapHeight)
    .justifyContent(FlexAlign.Center).alignItems(HorizontalAlign.Center)
    .backgroundColor(this.activeDigit === digit ?
      (this.notesMode ? this.palette.secondary : this.palette.keycapActiveFace) : this.palette.keycapFace)
    .borderRadius(this.columns > 6 ? 12 : 16)
    .opacity(this.showRemaining && this.remainingOf(digit) <= 0 && this.activeDigit !== digit ? 0.35 : 1)
    .enabled(!(this.showRemaining && this.remainingOf(digit) <= 0 && this.activeDigit !== digit))
    .accessibilityGroup(true)
    .accessibilityText(digitToChar(digit, true) + (this.showRemaining ?
      t(`，剩余 ${this.remainingOf(digit)} 个`, `, ${this.remainingOf(digit)} left`, this.lang) : ''))
    .gesture(
      GestureGroup(
        GestureMode.Exclusive,
        LongPressGesture({ duration: 500 }).onAction(() => { this.onDigitLongPress(digit) }),
        TapGesture().onAction(() => { this.onDigitTap(digit) })
      )
    )
  }

  @Builder
  private buildToolButton(
    icon: Resource,
    label: string,
    active: () => boolean,
    disabled: () => boolean,
    onTap: () => void,
    onLong: (() => void) | null
  ) {
    Column({ space: 3 }) {
      SymbolGlyph(icon).fontSize(this.toolbarHeight < 48 ? 17 : 21)
        .fontColor([active() ? this.palette.onPrimary : this.palette.onSurface])
      Text(label)
        .fontSize(12).minFontSize(10).maxFontSize(12).maxLines(1)
        .fontWeight(FontWeight.Medium)
        .fontColor(active() ? this.palette.onPrimary : this.palette.onSurfaceMuted)
    }
    .height(this.toolbarHeight).layoutWeight(1)
    .justifyContent(FlexAlign.Center).alignItems(HorizontalAlign.Center)
    .backgroundColor(active() ? this.palette.primary : Color.Transparent).borderRadius(16)
    .enabled(!disabled()).opacity(disabled() ? 0.4 : 1.0)
    .accessibilityGroup(true).accessibilityText(label)
    .accessibilityDescription(onLong ? t('长按查看更多操作', 'Hold for more actions', this.lang) : '')
    .gesture(
      GestureGroup(
        GestureMode.Exclusive,
        LongPressGesture({ duration: 500 }).onAction(() => {
          if (onLong) onLong()
          else onTap()
        }),
        TapGesture().onAction(() => { onTap() })
      )
    )
  }

  @Builder
  private buildKeypadSection() {
    Column({ space: KEY_ROW_GAP }) {
      ForEach(this.digitRows(), (row: number[]) => {
        Row({ space: 4 }) {
          ForEach(row, (digit: number) => {
            this.buildKeycap(digit)
          }, (digit: number) => String(digit))
        }
        .width((this.panelWidth + 4) * row.length / this.columns - 4)
      }, (row: number[]) => row.join('_'))
    }
    .width('100%').alignItems(HorizontalAlign.Center)
  }

  @Builder
  private buildToolbarSection() {
    Row({ space: 4 }) {
      this.buildToolButton($r('sys.symbol.arrow_counterclockwise'), t('撤销', 'Undo', this.lang),
        () => false, () => !this.canUndo && !this.canRedo, () => { this.onUndo() }, () => { this.onOpenUndoMenu() })
      if (!this.disableHints) {
        this.buildToolButton($r('sys.symbol.lightbulb'), t('提示', 'Hint', this.lang),
          () => false, () => false, () => { this.onHint() }, null)
      }
      this.buildToolButton($r('sys.symbol.pencil_line'), t('草稿', 'Notes', this.lang),
        () => this.notesMode, () => false, () => { this.onToggleNotes() }, () => { this.onOpenNotesMenu() })
      this.buildToolButton($r('sys.symbol.eraser_line'), t('擦除', 'Erase', this.lang),
        () => this.eraseMode, () => false, () => { this.onErase() }, () => { this.onEraseLongPress() })
      if (this.advancedHintEnabled) {
        this.buildToolButton($r('sys.symbol.wand_and_stars'), t('智解', 'Smart', this.lang),
          () => false, () => false, () => { this.onSmartHint() }, null)
      }
    }
    .width('100%')
  }

  build() {
    Column({ space: TOOL_GAP }) {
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
