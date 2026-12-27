import { CeramicBoard } from '../components/CeramicBoard'
import { decodeBoardToGrid } from '../core/Codec'
import { Cell } from '../core/Types'
import { AdaptiveLayoutPlan } from '../core/Viewport'
import { ResolvedLang, t } from '../i18n/Strings'
import { ThemePalette } from '../theme/Palette'
import { BoardPaint, publishBoardPaint, sharedUi } from '../ui/LiveModel'

// Valid rule-compliant heart-shaped 9x9 Sudoku showcase (no row/col/box duplicates)
const VALID_HEART_BOARD: string =
  '000000000' +
  '053000140' +
  '198702563' +
  '826153497' +
  '045976830' +
  '007489600' +
  '000625000' +
  '000010000' +
  '000000000'

@Component
export struct WelcomeView {
  @Prop lang: ResolvedLang = 'zh'
  @StorageProp('uiTick') @Watch('onUiTick') uiTick: number = 0
  @State layout: AdaptiveLayoutPlan = sharedUi.layout
  @State palette: ThemePalette = sharedUi.palette
  onStart: () => void = () => {}
  onOpenLanguage: () => void = () => {}
  onOpenBackup: () => void = () => {}
  onOpenSettings: () => void = () => {}

  @State private selectedRow: number = 3
  @State private selectedCol: number = 4
  @State private renderTick: number = 0
  private heartGrid: Cell[][] = decodeBoardToGrid(VALID_HEART_BOARD, VALID_HEART_BOARD, 9)

  private syncLive(): void {
    if (this.uiTick <= 0) return
    this.layout = sharedUi.layout
    this.palette = sharedUi.palette
  }

  private onUiTick(): void {
    this.syncLive()
    this.publishWelcomePaint()
  }

  aboutToAppear(): void {
    this.onUiTick()
  }

  private publishWelcomePaint(): void {
    const paint = new BoardPaint()
    paint.grid = this.heartGrid
    paint.palette = this.palette
    paint.zoomKey = 'welcome_9'
    publishBoardPaint('welcome', paint)
  }

  @Builder
  private buildHero() {
    Column({ space: 14 }) {
      CeramicBoard({
        slotId: 'welcome',
        boardSize: Math.min(this.layout.masterWidth, this.layout.useTwoColumnLobby ? 284 : 224),
        gridSize: 9,
        sectionHeight: 3,
        sectionWidth: 3,
        renderVersion: this.renderTick + this.uiTick,
        selectedRow: this.selectedRow,
        selectedCol: this.selectedCol,
        highlightDigit: 0,
        positionLines: true,
        crossHighlight: false,
        highlightIdentical: true,
        showNotes: false,
        paused: false,
        showSolution: false,
        zoomable: false,
        grid: this.heartGrid,
        solvedValues: [],
        notes: [],
        cages: [],
        palette: this.palette,
        onCellTap: (r: number, c: number) => {
          this.selectedRow = r
          this.selectedCol = c
          this.renderTick++
        }
      })

      Text('LibreSudoku')
        .fontSize(28)
        .fontWeight(FontWeight.Bold)
        .fontColor(this.palette.onSurface)

      Text(t(
        '经典与杀手数独，离线也能玩。每天一道新挑战。',
        'Play Classic and Killer Sudoku offline. Try a new puzzle every day.',
        this.lang
      ))
        .fontSize(14)
        .lineHeight(21)
        .textAlign(TextAlign.Center)
        .fontColor(this.palette.onSurfaceMuted)
    }
    .alignItems(HorizontalAlign.Center)
  }

  @Builder
  private buildActions() {
    Column({ space: 12 }) {
      Button(t('开始游戏', 'Start playing', this.lang))
        .width('100%')
        .height(54)
        .fontSize(16)
        .fontWeight(FontWeight.Bold)
        .fontColor(this.palette.onPrimary)
        .backgroundColor(this.palette.primary)
        .borderRadius(27)
        .onClick(() => { this.onStart() })

      Column({ space: 2 }) {
        this.quickRow(t('应用语言', 'App Language', this.lang), $r('sys.symbol.worldclock'), () => { this.onOpenLanguage() })
        Divider().color(this.palette.outlineSoft).margin({ left: 16, right: 16 })
        this.quickRow(t('从备份恢复', 'Restore Backup', this.lang), $r('sys.symbol.archivebox'), () => { this.onOpenBackup() })
        Divider().color(this.palette.outlineSoft).margin({ left: 16, right: 16 })
        this.quickRow(t('外观与玩法设置', 'Settings', this.lang), $r('sys.symbol.gearshape'), () => { this.onOpenSettings() })
      }
      .width('100%')
      .backgroundColor(this.palette.surfaceCard)
      .borderRadius(22)

    }
    .width('100%')
  }

  @Builder
  private quickRow(label: string, icon: Resource, action: () => void) {
    Row({ space: 12 }) {
      SymbolGlyph(icon).fontSize(21).fontColor([this.palette.primary])
      Text(label)
        .fontSize(15)
        .fontColor(this.palette.onSurface)
        .layoutWeight(1)
      SymbolGlyph($r('sys.symbol.chevron_forward')).fontSize(15).fontColor([this.palette.onSurfaceMuted])
    }
    .width('100%')
    .height(54)
    .padding({ left: 16, right: 16 })
    .onClick(action)
  }

  build() {
    Scroll() {
      Column() {
        if (this.layout.useTwoColumnLobby) {
          Row({ space: this.layout.paneGap }) {
            Column() {
              this.buildHero()
            }
            .width(this.layout.masterWidth)
            .alignItems(HorizontalAlign.Center)

            Column() {
              this.buildActions()
            }
            .width(this.layout.detailWidth)
            .justifyContent(FlexAlign.Center)
          }
          .width('100%')
          .constraintSize({ maxWidth: this.layout.contentMaxWidth - 2 * this.layout.pagePaddingH })
          .alignItems(VerticalAlign.Center)
        } else {
          Column({ space: 24 }) {
            this.buildHero()
            this.buildActions()
          }
          .width('100%')
          .constraintSize({ maxWidth: 460 })
        }
      }
      .width('100%')
      .constraintSize({ minHeight: '100%' })
      .justifyContent(FlexAlign.Center)
      .alignItems(HorizontalAlign.Center)
      .padding({ left: this.layout.pagePaddingH, right: this.layout.pagePaddingH, top: 24, bottom: 28 })
    }
    .width('100%')
    .height('100%')
    .scrollBar(BarState.Off)
    .edgeEffect(EdgeEffect.Spring)
  }
}
