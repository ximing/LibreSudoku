import { IconAction } from '../components/Navigation'
import { clearBackHandler, setBackHandler } from '../ui/BackHandler'
import { CeramicBoard } from '../components/CeramicBoard'
import { decodeBoardToGrid } from '../core/Codec'
import {
  AppLangCode,
  AppSettings,
  BoardFontSize,
  CLASSIC_GAME_TYPES,
  DarkThemeMode,
  GameType,
  InputMethod,
  MistakesMethod,
  PaletteStyle,
  getBoardSpec
} from '../core/Types'
import { AdaptiveLayoutPlan } from '../core/Viewport'
import { ResolvedLang, formatTimestamp, gameTypeLabel, paletteStyleLabel, t } from '../i18n/Strings'
import { SEED_COLOR_PRESETS, SeedColorPreset, ThemePalette } from '../theme/Palette'
import { BoardPaint, publishBoardPaint, sharedUi } from '../ui/LiveModel'

type SettingsCategory = 'appearance' | 'board' | 'gameplay' | 'assistance' | 'advancedHint' | 'language' | 'other'

const PREVIEW_BOARD_6: string = '103050060402301060040205502010010604'
const PREVIEW_BOARD_9: string =
  '530070000600195000098000060800060003400803001700020006060000280000419005000080079'
const PREVIEW_BOARD_12: string = '1030507090b0' + '000000000000'.repeat(10) + '0c0a08060402'

const DATE_PRESETS: string[] = ['', 'dd/MM/yy', 'dd.MM.yy', 'MM/dd/yy', 'yyyy-MM-dd']

interface SettingsSnapshot {
  settings: AppSettings
}

@Component
export struct SettingsView {
  @Prop lang: ResolvedLang = 'zh'
  @Prop initialCategory: string = ''
  @Prop launchedFromGame: boolean = false
  @Prop @Watch('onUiTick') settingsVersion: number = 0

  @StorageProp('uiTick') @Watch('onUiTick') uiTick: number = 0
  @State private snapshot: SettingsSnapshot = { settings: sharedUi.settings }
  @State layout: AdaptiveLayoutPlan = sharedUi.layout
  @State palette: ThemePalette = sharedUi.palette

  onBack: () => void = () => {}
  onUpdateSettings: (mutator: (s: AppSettings) => void) => void = () => {}
  onClearAllStats: () => void = () => {}
  onNotify: (msg: string) => void = () => {}

  @State @Watch('onUiTick') private activeCategory: SettingsCategory | null = null
  @State private customHexInput: string = ''
  @State private customDateInput: string = ''
  @State @Watch('onUiTick') private previewType: GameType = GameType.Default9x9
  @State private previewRow: number = 1
  @State private previewCol: number = 1
  @State @Watch('onUiTick') private previewTick: number = 0
  @State private showClearConfirm: boolean = false

  aboutToDisappear(): void {
    clearBackHandler('settings')
  }

  aboutToAppear(): void {
    setBackHandler('settings', (overlayOnly: boolean): boolean => {
      if (this.showClearConfirm) {
        this.showClearConfirm = false
        return true
      }
      return !overlayOnly && this.dismissDetail()
    })
    this.customHexInput = this.snapshot.settings.seedColorHex
    this.customDateInput = this.snapshot.settings.dateFormat
    if (this.initialCategory.length > 0) {
      this.activeCategory = this.initialCategory as SettingsCategory
    } else if (this.layout.useMasterDetail) {
      this.activeCategory = 'appearance'
    }
    this.onUiTick()
  }

  private dismissDetail(): boolean {
    if (this.layout.useMasterDetail || this.activeCategory === null || this.initialCategory.length > 0) return false
    this.activeCategory = null
    return true
  }

  private onUiTick(): void {
    this.syncLive()
    if (this.activeCategory === 'board') this.publishSettingsPaint()
  }

  private syncLive(): void {
    if (this.uiTick <= 0) return
    // The repository mutates settings in place. Publish a new reference for
    // ArkUI without copying the complete daily challenge history on each tap.
    this.snapshot = { settings: sharedUi.settings }
    this.layout = sharedUi.layout
    this.palette = sharedUi.palette
  }

  private publishSettingsPaint(): void {
    const spec = getBoardSpec(this.previewType)
    const paint = new BoardPaint()
    paint.grid = decodeBoardToGrid(this.previewBoardStr(), this.previewBoardStr(), spec.size)
    paint.palette = this.palette
    paint.zoomKey = `settings_${spec.size}`
    publishBoardPaint('settings', paint)
  }

  private previewBoardStr(): string {
    if (this.previewType === GameType.Default6x6) return PREVIEW_BOARD_6
    if (this.previewType === GameType.Default12x12) return PREVIEW_BOARD_12
    return PREVIEW_BOARD_9
  }

  private categoryList(): SettingsCategory[] {
    return ['appearance', 'board', 'gameplay', 'assistance', 'advancedHint', 'language', 'other']
  }

  private categoryTitle(cat: SettingsCategory): string {
    switch (cat) {
      case 'appearance':
        return t('外观与主题', 'Appearance', this.lang)
      case 'board':
        return t('棋盘外观', 'Board Theme', this.lang)
      case 'gameplay':
        return t('玩法与操控', 'Gameplay', this.lang)
      case 'assistance':
        return t('解题辅助', 'Assistance', this.lang)
      case 'advancedHint':
        return t('智能提示', 'Advanced Hint', this.lang)
      case 'language':
        return t('应用语言', 'App Language', this.lang)
      case 'other':
        return t('其他设置', 'Other', this.lang)
    }
  }

  private categoryIcon(cat: SettingsCategory): Resource {
    switch (cat) {
      case 'appearance':
        return $r('sys.symbol.paintpalette')
      case 'board':
        return $r('sys.symbol.grid')
      case 'gameplay':
        return $r('sys.symbol.gamecontroller')
      case 'assistance':
        return $r('sys.symbol.lightbulb')
      case 'advancedHint':
        return $r('sys.symbol.wand_and_stars')
      case 'language':
        return $r('sys.symbol.worldclock')
      case 'other':
        return $r('sys.symbol.gearshape')
    }
  }

  @Builder
  private switchRow(title: string, subtitle: string, checked: () => boolean, onChange: (v: boolean) => void) {
    Row({ space: 12 }) {
      Column({ space: 2 }) {
        Text(title).fontSize(16).fontWeight(FontWeight.Medium).fontColor(this.palette.onSurface)
        if (subtitle.length > 0) {
          Text(subtitle).fontSize(12).fontColor(this.palette.onSurfaceMuted)
        }
      }
      .layoutWeight(1).alignItems(HorizontalAlign.Start)

      Toggle({ type: ToggleType.Switch, isOn: checked() })
        .selectedColor(this.palette.primary)
        .onChange(onChange)
    }
    .width('100%')
    .padding({ left: 14, right: 14, top: 12, bottom: 12 })
  }

  @Builder
  private choiceChip(label: string, active: () => boolean, onTap: () => void) {
    Text(label)
      .fontSize(14)
      .fontWeight(FontWeight.Medium)
      .fontColor(active() ? this.palette.primary : this.palette.onSurface)
      .padding({ left: 12, right: 12, top: 7, bottom: 7 }).constraintSize({ minHeight: 40, minWidth: 40 })
      .backgroundColor(active() ? this.palette.primaryContainer : this.palette.surfaceLow)
      .borderRadius(999)
      .margin({ right: 6, bottom: 6 })
      .onClick(onTap)
  }

  @Builder
  private buildCategoryDetail() {
    Scroll() {
      Column({ space: 12 }) {
        if ((this.activeCategory ?? 'appearance') === 'appearance') {
          Column({ space: 10 }) {
            Text(t('深色模式', 'Dark Theme', this.lang)).fontSize(14).fontWeight(FontWeight.Bold).fontColor(this.palette.onSurface).width('100%')
            Flex({ wrap: FlexWrap.Wrap }) {
              this.choiceChip(t('跟随系统', 'System', this.lang), () => this.snapshot.settings.darkTheme === DarkThemeMode.FollowSystem, () => {
                this.onUpdateSettings((s: AppSettings) => { s.darkTheme = DarkThemeMode.FollowSystem })
              })
              this.choiceChip(t('浅色', 'Light', this.lang), () => this.snapshot.settings.darkTheme === DarkThemeMode.Light, () => {
                this.onUpdateSettings((s: AppSettings) => { s.darkTheme = DarkThemeMode.Light })
              })
              this.choiceChip(t('深色', 'Dark', this.lang), () => this.snapshot.settings.darkTheme === DarkThemeMode.Dark, () => {
                this.onUpdateSettings((s: AppSettings) => { s.darkTheme = DarkThemeMode.Dark })
              })
            }.width('100%')

            this.switchRow(
              t('纯黑背景', 'Pure Black AMOLED', this.lang),
              t('深色模式下使用纯黑背景以节省 OLED 功耗', 'Use a black background in dark mode', this.lang),
              () => this.snapshot.settings.amoledBlack,
              (v: boolean) => { this.onUpdateSettings((s: AppSettings) => { s.amoledBlack = v }) }
            )
          }
          .width('100%').padding(14).backgroundColor(this.palette.surfaceCard).borderRadius(20)

          // Theme seed colors + custom hex
          Column({ space: 10 }) {
            Text(t('主题色', 'Theme color', this.lang)).fontSize(14).fontWeight(FontWeight.Bold).fontColor(this.palette.onSurface).width('100%')
            Flex({ wrap: FlexWrap.Wrap }) {
              ForEach(SEED_COLOR_PRESETS, (preset: SeedColorPreset) => {
                Row({ space: 6 }) {
                  Stack() {
                    Row().width(18).height(18).borderRadius(9).backgroundColor(preset.hex)
                    if (this.snapshot.settings.seedColorHex.toUpperCase() === preset.hex) {
                      SymbolGlyph($r('sys.symbol.checkmark')).fontSize(12).fontColor(['#FFFFFF'])
                    }
                  }
                  Text(this.lang === 'zh' ? preset.labelZh : preset.labelEn)
                    .fontSize(12)
                    .fontColor(this.snapshot.settings.seedColorHex.toUpperCase() === preset.hex ? this.palette.primary : this.palette.onSurface)
                }
                .padding({ left: 10, right: 12, top: 6, bottom: 6 }).constraintSize({ minHeight: 40, minWidth: 40 })
                .margin({ right: 6, bottom: 6 })
                .backgroundColor(this.snapshot.settings.seedColorHex.toUpperCase() === preset.hex ? this.palette.primaryContainer : this.palette.surfaceLow)
                .borderRadius(999)
                .onClick(() => {
                  this.customHexInput = preset.hex
                  this.onUpdateSettings((s: AppSettings) => { s.seedColorHex = preset.hex })
                })
              }, (p: SeedColorPreset) => `seed_${p.id}`)
            }.width('100%')

            Row({ space: 8 }) {
              TextInput({ text: this.customHexInput, placeholder: '#2E7D4F' })
                .fontColor(this.palette.onSurface).placeholderColor(this.palette.onSurfaceMuted).caretColor(this.palette.primary)
                .layoutWeight(1).backgroundColor(this.palette.surfaceLow).borderRadius(20)
                .onChange((v: string) => { this.customHexInput = v })
              Button(t('应用色值', 'Apply Hex', this.lang))
                .height(44).fontSize(14).fontColor(this.palette.onPrimary).backgroundColor(this.palette.primary).borderRadius(22)
                .onClick(() => {
                  const clean = this.customHexInput.trim().replace(/^#/, '')
                  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
                    const hex = `#${clean.toUpperCase()}`
                    this.customHexInput = hex
                    this.onUpdateSettings((s: AppSettings) => { s.seedColorHex = hex })
                  } else {
                    this.onNotify(t('请输入 6 位十六进制色值，如 #2E7D4F', 'Enter a 6-digit hex color like #2E7D4F', this.lang))
                  }
                })
            }.width('100%')
          }
          .width('100%').padding(14).backgroundColor(this.palette.surfaceCard).borderRadius(20)

          // Monet palette style
          Column({ space: 8 }) {
            Text(t('莫奈色板风格', 'Monet Palette Style', this.lang)).fontSize(14).fontWeight(FontWeight.Bold).fontColor(this.palette.onSurface).width('100%')
            Flex({ wrap: FlexWrap.Wrap }) {
              ForEach([0, 1, 2, 3, 4, 5, 6, 7, 8], (idx: number) => {
                this.choiceChip(paletteStyleLabel(idx as PaletteStyle, this.lang), () => this.snapshot.settings.paletteStyle === idx, () => {
                  this.onUpdateSettings((s: AppSettings) => { s.paletteStyle = idx as PaletteStyle })
                })
              }, (idx: number) => `ps_${idx}`)
            }.width('100%')
          }
          .width('100%').padding(14).backgroundColor(this.palette.surfaceCard).borderRadius(20)

          // Date format
          Column({ space: 8 }) {
            Text(t('日期格式', 'Date Format', this.lang)).fontSize(14).fontWeight(FontWeight.Bold).fontColor(this.palette.onSurface).width('100%')
            Flex({ wrap: FlexWrap.Wrap }) {
              ForEach(DATE_PRESETS, (fmt: string) => {
                this.choiceChip(fmt.length === 0 ? t('系统默认', 'System', this.lang) : fmt, () => this.snapshot.settings.dateFormat === fmt, () => {
                  this.customDateInput = fmt
                  this.onUpdateSettings((s: AppSettings) => { s.dateFormat = fmt })
                })
              }, (fmt: string) => `df_${fmt}`)
            }.width('100%')
            Row({ space: 8 }) {
              TextInput({ text: this.customDateInput, placeholder: 'yyyy-MM-dd' })
                .fontColor(this.palette.onSurface).placeholderColor(this.palette.onSurfaceMuted).caretColor(this.palette.primary)
                .layoutWeight(1).backgroundColor(this.palette.surfaceLow).borderRadius(20)
                .onChange((v: string) => { this.customDateInput = v })
              Button(t('应用', 'Apply', this.lang))
                .height(44).fontSize(14).fontColor(this.palette.onPrimary).backgroundColor(this.palette.primary).borderRadius(22)
                .onClick(() => {
                  this.onUpdateSettings((s: AppSettings) => { s.dateFormat = this.customDateInput.trim() })
                })
            }.width('100%')
            Text(t('预览：', 'Preview: ', this.lang) + formatTimestamp(Math.floor(Date.now() / 1000), this.snapshot.settings.dateFormat, this.lang))
              .fontSize(12).fontColor(this.palette.onSurfaceMuted).width('100%')
          }
          .width('100%').padding(14).backgroundColor(this.palette.surfaceCard).borderRadius(20)
        } else if ((this.activeCategory ?? 'appearance') === 'board') {
          Column({ space: 10 }) {
            Flex({ wrap: FlexWrap.Wrap }) {
              ForEach(CLASSIC_GAME_TYPES, (gt: GameType) => {
                this.choiceChip(`${getBoardSpec(gt).size} × ${getBoardSpec(gt).size}`, () => this.previewType === gt, () => {
                  this.previewType = gt
                  this.previewRow = 1
                  this.previewCol = 1
                  this.previewTick++
                })
              }, (gt: GameType) => `pt_${gt}`)
            }
            CeramicBoard({
              slotId: 'settings',
              boardSize: Math.min(this.layout.detailWidth - 32, 280),
              gridSize: getBoardSpec(this.previewType).size,
              sectionHeight: getBoardSpec(this.previewType).sectionHeight,
              sectionWidth: getBoardSpec(this.previewType).sectionWidth,
              renderVersion: this.previewTick + this.settingsVersion * 10 + this.uiTick,
              selectedRow: this.previewRow,
              selectedCol: this.previewCol,
              highlightDigit: 0,
              positionLines: this.snapshot.settings.positionLines,
              crossHighlight: this.snapshot.settings.crossHighlight,
              highlightIdentical: this.snapshot.settings.highlightIdentical,
              showNotes: false,
              fontSizeMode: this.snapshot.settings.boardFontSize,
              paused: false,
              showSolution: false,
              zoomable: false,
              grid: decodeBoardToGrid(this.previewBoardStr(), this.previewBoardStr(), getBoardSpec(this.previewType).size),
              solvedValues: [],
              notes: [],
              cages: [],
              palette: this.palette,
              onCellTap: (r: number, c: number) => {
                this.previewRow = r
                this.previewCol = c
                this.previewTick++
              }
            })
          }
          .width('100%').padding(14).alignItems(HorizontalAlign.Center)
          .backgroundColor(this.palette.surfaceCard).borderRadius(20)

          Column() {
            this.switchRow(
              t('棋盘应用主题强调色', 'Apply Accent Colors', this.lang),
              t('关闭后使用中性黑白灰棋盘配色', 'Use neutral tones when turned off', this.lang),
              () => this.snapshot.settings.monetSudokuBoard,
              (v: boolean) => { this.onUpdateSettings((s: AppSettings) => { s.monetSudokuBoard = v }) }
            )
            Divider().color(this.palette.outlineSoft)
            this.switchRow(
              t('十字定位高亮线', 'Position Lines', this.lang),
              t('高亮当前选中格所在的整行、整列与同宫', 'Highlight selected row, column, and box', this.lang),
              () => this.snapshot.settings.positionLines,
              (v: boolean) => { this.onUpdateSettings((s: AppSettings) => { s.positionLines = v }) }
            )
            Divider().color(this.palette.outlineSoft)
            this.switchRow(
              t('交叉宫格高亮', 'Cross Box Highlight', this.lang),
              t('高亮选中格所在行和列经过的宫格', 'Highlight boxes along selected row & column', this.lang),
              () => this.snapshot.settings.crossHighlight,
              (v: boolean) => { this.onUpdateSettings((s: AppSettings) => { s.crossHighlight = v }) }
            )
            Divider().color(this.palette.outlineSoft)
            Column({ space: 8 }) {
              Text(t('棋盘数字字号', 'Board Font Size', this.lang)).fontSize(14).fontWeight(FontWeight.Medium).fontColor(this.palette.onSurface).width('100%')
              Row({ space: 6 }) {
                this.choiceChip(t('自动', 'Auto', this.lang), () => this.snapshot.settings.boardFontSize === BoardFontSize.Auto, () => {
                  this.onUpdateSettings((s: AppSettings) => { s.boardFontSize = BoardFontSize.Auto })
                })
                this.choiceChip(t('小', 'Small', this.lang), () => this.snapshot.settings.boardFontSize === BoardFontSize.Small, () => {
                  this.onUpdateSettings((s: AppSettings) => { s.boardFontSize = BoardFontSize.Small })
                })
                this.choiceChip(t('中', 'Medium', this.lang), () => this.snapshot.settings.boardFontSize === BoardFontSize.Medium, () => {
                  this.onUpdateSettings((s: AppSettings) => { s.boardFontSize = BoardFontSize.Medium })
                })
                this.choiceChip(t('大', 'Large', this.lang), () => this.snapshot.settings.boardFontSize === BoardFontSize.Large, () => {
                  this.onUpdateSettings((s: AppSettings) => { s.boardFontSize = BoardFontSize.Large })
                })
              }.width('100%')
            }.width('100%').padding(14)
          }
          .width('100%').backgroundColor(this.palette.surfaceCard).borderRadius(20)
        } else if ((this.activeCategory ?? 'appearance') === 'gameplay') {
          Column() {
            Column({ space: 8 }) {
              Text(t('输入方式', 'Input Method', this.lang)).fontSize(14).fontWeight(FontWeight.Medium).fontColor(this.palette.onSurface).width('100%')
              Row({ space: 8 }) {
                this.choiceChip(t('先选数字（推荐）', 'Digit First', this.lang), () => this.snapshot.settings.inputMethod === InputMethod.DigitFirst, () => {
                  this.onUpdateSettings((s: AppSettings) => { s.inputMethod = InputMethod.DigitFirst })
                })
                this.choiceChip(t('先选格子', 'Cell First', this.lang), () => this.snapshot.settings.inputMethod === InputMethod.CellFirst, () => {
                  this.onUpdateSettings((s: AppSettings) => { s.inputMethod = InputMethod.CellFirst })
                })
              }.width('100%')
            }.width('100%').padding(14)
            Divider().color(this.palette.outlineSoft)
            this.switchRow(
              t('功能栏置于数字键上方', 'Toolbar Above Numbers', this.lang),
              '',
              () => this.snapshot.settings.funKeyboardOverNumbers,
              (v: boolean) => { this.onUpdateSettings((s: AppSettings) => { s.funKeyboardOverNumbers = v }) }
            )
            Divider().color(this.palette.outlineSoft)
            this.switchRow(
              t('错误次数上限（3 颗心）', 'Mistakes Limit (3 Hearts)', this.lang),
              t('累计 3 次错误后结束本局（仍可重新开始）', 'End game after 3 mistakes', this.lang),
              () => this.snapshot.settings.mistakesLimit,
              (v: boolean) => { this.onUpdateSettings((s: AppSettings) => { s.mistakesLimit = v }) }
            )
            Divider().color(this.palette.outlineSoft)
            this.switchRow(
              t('禁用普通提示按钮', 'Disable Hints', this.lang),
              '',
              () => this.snapshot.settings.disableHints,
              (v: boolean) => { this.onUpdateSettings((s: AppSettings) => { s.disableHints = v }) }
            )
            Divider().color(this.palette.outlineSoft)
            this.switchRow(
              t('桌游音效', 'Tabletop Sound Effects', this.lang),
              t('落子、草稿、完成行列宫与通关提示音', 'Place, draft, unit shimmer, and victory audio', this.lang),
              () => this.snapshot.settings.soundEffectsEnabled,
              (v: boolean) => { this.onUpdateSettings((s: AppSettings) => { s.soundEffectsEnabled = v }) }
            )
            Divider().color(this.palette.outlineSoft)
            this.switchRow(
              t('显示计时器', 'Show Timer', this.lang),
              '',
              () => this.snapshot.settings.showTimer,
              (v: boolean) => { this.onUpdateSettings((s: AppSettings) => { s.showTimer = v }) }
            )
            Divider().color(this.palette.outlineSoft)
            this.switchRow(
              t('重新开始时重置计时器', 'Reset Timer on Restart', this.lang),
              '',
              () => this.snapshot.settings.resetTimerOnRestart,
              (v: boolean) => { this.onUpdateSettings((s: AppSettings) => { s.resetTimerOnRestart = v }) }
            )
          }
          .width('100%').backgroundColor(this.palette.surfaceCard).borderRadius(20)
        } else if ((this.activeCategory ?? 'appearance') === 'assistance') {
          Column() {
            Column({ space: 8 }) {
              Text(t('错误检查方式', 'Mistakes Checking', this.lang)).fontSize(14).fontWeight(FontWeight.Medium).fontColor(this.palette.onSurface).width('100%')
              Flex({ wrap: FlexWrap.Wrap }) {
                this.choiceChip(t('关闭', 'Off', this.lang), () => this.snapshot.settings.mistakesMethod === MistakesMethod.Off, () => {
                  this.onUpdateSettings((s: AppSettings) => { s.mistakesMethod = MistakesMethod.Off })
                })
                this.choiceChip(t('规则冲突', 'Rule Violations', this.lang), () => this.snapshot.settings.mistakesMethod === MistakesMethod.RuleViolations, () => {
                  this.onUpdateSettings((s: AppSettings) => { s.mistakesMethod = MistakesMethod.RuleViolations })
                })
                this.choiceChip(t('对照最终答案', 'Compare Solution', this.lang), () => this.snapshot.settings.mistakesMethod === MistakesMethod.CompareSolution, () => {
                  this.onUpdateSettings((s: AppSettings) => { s.mistakesMethod = MistakesMethod.CompareSolution })
                })
              }.width('100%')
            }.width('100%').padding(14)
            Divider().color(this.palette.outlineSoft)
            this.switchRow(
              t('高亮相同数字', 'Highlight Identical Values', this.lang),
              '',
              () => this.snapshot.settings.highlightIdentical,
              (v: boolean) => { this.onUpdateSettings((s: AppSettings) => { s.highlightIdentical = v }) }
            )
            Divider().color(this.palette.outlineSoft)
            this.switchRow(
              t('显示数字剩余次数', 'Remaining Digit Uses', this.lang),
              t('数字用完后自动淡化按键', 'Fade exhausted number keys', this.lang),
              () => this.snapshot.settings.remainingUses,
              (v: boolean) => { this.onUpdateSettings((s: AppSettings) => { s.remainingUses = v }) }
            )
            Divider().color(this.palette.outlineSoft)
            this.switchRow(
              t('自动清除关联草稿', 'Auto-Erase Notes', this.lang),
              t('落子后自动清除同行、同列、同宫的相同草稿', 'Remove placed digit from peer notes automatically', this.lang),
              () => this.snapshot.settings.autoEraseNotes,
              (v: boolean) => { this.onUpdateSettings((s: AppSettings) => { s.autoEraseNotes = v }) }
            )
          }
          .width('100%').backgroundColor(this.palette.surfaceCard).borderRadius(20)
        } else if ((this.activeCategory ?? 'appearance') === 'advancedHint') {
          Column() {
            this.switchRow(
              t('启用智能逻辑提示', 'Enable Advanced Hint', this.lang),
              t('在游戏工具栏显示「智解」按钮，逐步演示逻辑推理且不加罚时', 'Show Smart Hint in toolbar without +30s time penalty', this.lang),
              () => this.snapshot.settings.advancedHint.enabled,
              (v: boolean) => { this.onUpdateSettings((s: AppSettings) => { s.advancedHint.enabled = v }) }
            )
            Divider().color(this.palette.outlineSoft)
            this.switchRow(
              t('检查已填错数字', 'Check Wrong Values', this.lang),
              '',
              () => this.snapshot.settings.advancedHint.checkWrongValue,
              (v: boolean) => { this.onUpdateSettings((s: AppSettings) => { s.advancedHint.checkWrongValue = v }) }
            )
            Divider().color(this.palette.outlineSoft)
            this.switchRow(
              t('唯余一格 (Full House)', 'Full House', this.lang),
              '',
              () => this.snapshot.settings.advancedHint.fullHouse,
              (v: boolean) => { this.onUpdateSettings((s: AppSettings) => { s.advancedHint.fullHouse = v }) }
            )
            Divider().color(this.palette.outlineSoft)
            this.switchRow(
              t('唯一候选数 (Naked Single)', 'Naked Single', this.lang),
              '',
              () => this.snapshot.settings.advancedHint.nakedSingle,
              (v: boolean) => { this.onUpdateSettings((s: AppSettings) => { s.advancedHint.nakedSingle = v }) }
            )
            Divider().color(this.palette.outlineSoft)
            this.switchRow(
              t('隐性唯一数 (Hidden Single)', 'Hidden Single', this.lang),
              '',
              () => this.snapshot.settings.advancedHint.hiddenSingle,
              (v: boolean) => { this.onUpdateSettings((s: AppSettings) => { s.advancedHint.hiddenSingle = v }) }
            )
          }
          .width('100%').backgroundColor(this.palette.surfaceCard).borderRadius(20)
        } else if ((this.activeCategory ?? 'appearance') === 'language') {
          Column({ space: 8 }) {
            ForEach(['system', 'zh', 'en'], (code: string) => {
              Row() {
                Text(code === 'system' ? t('跟随系统语言', 'Follow System', this.lang) : (code === 'zh' ? '简体中文' : 'English'))
                  .fontSize(16).fontWeight(FontWeight.Medium).fontColor(this.palette.onSurface).layoutWeight(1)
                if (this.snapshot.settings.language === code) {
                  SymbolGlyph($r('sys.symbol.checkmark')).fontSize(18).fontColor([this.palette.primary])
                }
              }
              .width('100%').padding(14)
              .backgroundColor(this.snapshot.settings.language === code ? this.palette.primaryContainer : this.palette.surfaceCard)
              .borderRadius(12)
              .onClick(() => {
                this.onUpdateSettings((s: AppSettings) => { s.language = code as AppLangCode })
              })
            }, (c: string) => `lang_${c}`)
          }
          .width('100%')
        } else if ((this.activeCategory ?? 'appearance') === 'other') {
          Column() {
            this.switchRow(
              t('记住上次选择的棋盘与难度', 'Remember Last Board & Difficulty', this.lang),
              '',
              () => this.snapshot.settings.saveLastSelectedDifficultyType,
              (v: boolean) => { this.onUpdateSettings((s: AppSettings) => { s.saveLastSelectedDifficultyType = v }) }
            )
            Divider().color(this.palette.outlineSoft)
            this.switchRow(
              t('游玩时保持屏幕常亮', 'Keep Screen Awake', this.lang),
              '',
              () => this.snapshot.settings.keepScreenOn,
              (v: boolean) => { this.onUpdateSettings((s: AppSettings) => { s.keepScreenOn = v }) }
            )
          }
          .width('100%').backgroundColor(this.palette.surfaceCard).borderRadius(20)

          Button(t('重置所有教学提示卡片', 'Reset Tutorial Tips', this.lang))
            .width('100%').height(44).fontColor(this.palette.onSurface).backgroundColor(this.palette.surfaceCard).borderRadius(12)
            .onClick(() => {
              this.onUpdateSettings((s: AppSettings) => {
                s.firstGame = true
                s.showStatsTip = true
                s.showStreakTip = true
              })
              this.onNotify(t('已重置提示卡片', 'Tutorial tips reset', this.lang))
            })

          if (!this.launchedFromGame) {
            Button(t('清空所有本地统计与记录', 'Clear All Local Data', this.lang))
              .width('100%').height(44).fontColor(this.palette.error).backgroundColor(this.palette.errorContainer).borderRadius(12)
              .onClick(() => { this.showClearConfirm = true })
          }
        }
      }
      .width('100%').padding({ bottom: 24 })
    }
    .width('100%').height('100%').align(Alignment.Top).scrollBar(BarState.Off).edgeEffect(EdgeEffect.Spring)
  }

  @Builder
  private buildCategoryList() {
    Column() {
      ForEach(this.categoryList(), (cat: SettingsCategory, index: number) => {
        if (index > 0) {
          Divider().color(this.palette.outlineSoft).margin({ left: 50, right: 16 })
        }
        Row({ space: 14 }) {
          SymbolGlyph(this.categoryIcon(cat)).fontSize(21).fontColor([this.palette.primary])
          Text(this.categoryTitle(cat))
            .fontSize(16).fontWeight(FontWeight.Medium).fontColor(this.palette.onSurface).layoutWeight(1)
          if (!this.layout.useMasterDetail) {
            SymbolGlyph($r('sys.symbol.chevron_forward')).fontSize(15).fontColor([this.palette.onSurfaceMuted])
          }
        }
        .width('100%').constraintSize({ minHeight: 58 }).padding(16)
        .backgroundColor((this.activeCategory ?? 'appearance') === cat && this.layout.useMasterDetail ?
          this.palette.primaryContainer : this.palette.surfaceCard)
        .accessibilityGroup(true)
        .onClick(() => { this.activeCategory = cat })
      }, (cat: SettingsCategory) => cat)
    }
    .width('100%').borderRadius(20).backgroundColor(this.palette.surfaceCard).clip(true)
  }

  build() {
    Stack() {
      Column({ space: 10 }) {
        Row({ space: 10 }) {
          IconAction({
            label: t('返回', 'Back', this.lang), tint: this.palette.onSurface,
            onPress: () => { if (!this.dismissDetail()) this.onBack() }
          })
          Text(
            !this.layout.useMasterDetail && this.activeCategory !== null
              ? this.categoryTitle(this.activeCategory)
              : t('设置', 'Settings', this.lang)
          )
            .fontSize(22).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).fontWeight(FontWeight.Bold).fontColor(this.palette.onSurface).layoutWeight(1)
        }
        .width('100%')

        if (this.layout.useMasterDetail) {
          Row({ space: this.layout.paneGap }) {
            Scroll() {
              this.buildCategoryList()
            }
            .width(this.layout.masterWidth).height('100%').align(Alignment.Top).scrollBar(BarState.Off)

            Column() {
              this.buildCategoryDetail()
            }
            .width(this.layout.detailWidth).height('100%')
          }
          .width('100%').layoutWeight(1)
        } else if (this.activeCategory !== null) {
          Column() {
            this.buildCategoryDetail()
          }
          .width('100%').layoutWeight(1)
        } else {
          Scroll() {
            this.buildCategoryList()
          }
          .width('100%').layoutWeight(1).align(Alignment.Top).scrollBar(BarState.Off)
        }
      }
      .width('100%')
      .height('100%')
      .constraintSize({ maxWidth: this.layout.contentMaxWidth })
      .padding({ left: this.layout.pagePaddingH, right: this.layout.pagePaddingH, top: 6, bottom: 12 })

      if (this.showClearConfirm) {
        Stack({ alignContent: Alignment.Center }) {
          Column().width('100%').height('100%').backgroundColor(this.palette.dialogMask).onClick(() => { this.showClearConfirm = false })
          Column({ space: 12 }) {
            Text(t('确认清空所有本地数据？', 'Clear all local data?', this.lang))
              .fontSize(17).fontWeight(FontWeight.Bold).fontColor(this.palette.onSurface)
            Text(t('所有棋盘、历史对局、文件夹和统计记录将被永久删除（不影响云端已备份内容）。', 'All local boards, saves, folders, and records will be permanently removed.', this.lang))
              .fontSize(13).fontColor(this.palette.onSurfaceMuted)
            Row({ space: 10 }) {
              Button(t('取消', 'Cancel', this.lang))
                .layoutWeight(1).fontColor(this.palette.onSurface).backgroundColor(this.palette.surfaceLow)
                .onClick(() => { this.showClearConfirm = false })
              Button(t('清空', 'Clear', this.lang))
                .layoutWeight(1).fontColor(this.palette.onError).backgroundColor(this.palette.error)
                .onClick(() => {
                  this.showClearConfirm = false
                  this.onClearAllStats()
                })
            }.width('100%')
          }
          .width('84%').constraintSize({ maxWidth: 360 }).padding(20)
          .backgroundColor(this.palette.surfaceCard).borderRadius(22)
        }
        .width('100%').height('100%')
      }
    }
    .width('100%')
    .height('100%')
  }
}
