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
  layout!: AdaptiveLayoutPlan
  palette!: ThemePalette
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
        boardSize: this.layout.useTwoColumnLobby ? 236 : 204,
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
        '离线优先的桌游质感数独：支持经典与杀手数独、6×6 / 9×9 / 12×12、每日挑战、交互式教学与可选云端同步。',
        'Calm, offline-first tabletop Sudoku with Classic & Killer boards, 6×6 / 9×9 / 12×12, daily challenges, interactive tutorials, and optional cloud sync.',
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
      Button(t('开始游戏', 'Start Playing', this.lang))
        .width('100%')
        .height(50)
        .fontSize(16)
        .fontWeight(FontWeight.Bold)
        .fontColor(this.palette.onPrimary)
        .backgroundColor(this.palette.primary)
        .borderRadius(14)
        .onClick(() => { this.onStart() })

      Column({ space: 2 }) {
        this.quickRow(t('应用语言', 'App Language', this.lang), '🌐', () => { this.onOpenLanguage() })
        Divider().color(this.palette.outlineSoft).margin({ left: 16, right: 16 })
        this.quickRow(t('从备份恢复', 'Restore Backup', this.lang), '📦', () => { this.onOpenBackup() })
        Divider().color(this.palette.outlineSoft).margin({ left: 16, right: 16 })
        this.quickRow(t('外观与玩法设置', 'Settings', this.lang), '⚙', () => { this.onOpenSettings() })
      }
      .width('100%')
      .backgroundColor(this.palette.surfaceCard)
      .borderRadius(16)
      .border({ width: 1, color: this.palette.outlineSoft })
    }
    .width('100%')
  }

  @Builder
  private quickRow(label: string, icon: string, action: () => void) {
    Row({ space: 12 }) {
      Text(icon).fontSize(18)
      Text(label)
        .fontSize(15)
        .fontColor(this.palette.onSurface)
        .layoutWeight(1)
      Text('›')
        .fontSize(18)
        .fontColor(this.palette.onSurfaceMuted)
    }
    .width('100%')
    .height(50)
    .padding({ left: 16, right: 16 })
    .onClick(action)
  }

  build() {
    Scroll() {
      Column() {
        if (this.layout.useTwoColumnLobby) {
          Row({ space: 32 }) {
            Column() {
              this.buildHero()
            }
            .layoutWeight(1)
            .alignItems(HorizontalAlign.Center)

            Column() {
              this.buildActions()
            }
            .layoutWeight(1)
            .justifyContent(FlexAlign.Center)
          }
          .width('100%')
          .constraintSize({ maxWidth: 880 })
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
