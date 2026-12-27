import { IconAction } from '../components/Navigation'
import { clearBackHandler, setBackHandler } from '../ui/BackHandler'
import { CeramicBoard } from '../components/CeramicBoard'
import { decodeBoardToGrid, decodeNotes } from '../core/Codec'
import { Cell, CellCoord, Note } from '../core/Types'
import { AdaptiveLayoutPlan } from '../core/Viewport'
import { ResolvedLang, formatTimestamp, t } from '../i18n/Strings'
import { ThemePalette } from '../theme/Palette'
import { BoardPaint, publishBoardPaint, sharedUi } from '../ui/LiveModel'

interface InteractiveStep {
  board: string
  notes: string
  highlightCells: CellCoord[]
  targetCell: CellCoord | null
  errorCells: CellCoord[]
  textZh: string
  textEn: string
}

interface TutorialLesson {
  id: string
  category: 'sudoku' | 'app'
  titleZh: string
  titleEn: string
  summaryZh: string
  summaryEn: string
  supportsErrorToggle: boolean
  steps: InteractiveStep[]
}

const TUTORIAL_LESSONS: TutorialLesson[] = [
  {
    id: 'rules',
    category: 'sudoku',
    titleZh: '数独基础规则（交互演示）',
    titleEn: 'Sudoku Rules (Interactive)',
    summaryZh: '每行、每列、每个 3×3 宫内 1–9 不可重复，支持实时高亮冲突',
    summaryEn: 'Digits 1–9 appear once per row, column, and box with live conflict preview',
    supportsErrorToggle: true,
    steps: [
      {
        board: '534678912672195348198342567859761423426853791713924856961537284287419635345286179',
        notes: '',
        highlightCells: [
          { row: 0, col: 0 }, { row: 0, col: 1 }, { row: 0, col: 2 },
          { row: 0, col: 3 }, { row: 0, col: 4 }, { row: 0, col: 5 },
          { row: 0, col: 6 }, { row: 0, col: 7 }, { row: 0, col: 8 }
        ],
        targetCell: null,
        errorCells: [],
        textZh: '第 1 步：标准 9×9 数独的每一行、每一列与每一个 3×3 宫都必须恰好包含数字 1 到 9，不重不漏。',
        textEn: 'Step 1: Every row, column, and 3×3 box in a 9×9 Sudoku must contain digits 1 through 9 exactly once.'
      },
      {
        board: '534678915672195348198342567859761423426853791713924856961537284287419635345286179',
        notes: '',
        highlightCells: [{ row: 0, col: 0 }, { row: 0, col: 8 }],
        targetCell: { row: 0, col: 8 },
        errorCells: [{ row: 0, col: 0 }, { row: 0, col: 8 }],
        textZh: '第 2 步：观察第一行两端同时出现数字 5——违反唯一性规则！打开下方「高亮错误」可实时看到冲突标红。',
        textEn: 'Step 2: Notice two 5s in the first row—a rule violation! Toggle "Highlight errors" below to see conflict markers.'
      }
    ]
  },
  {
    id: 'basic',
    category: 'sudoku',
    titleZh: '基础排除与唯一数（6 步演练）',
    titleEn: 'Basic Deduction (6-Step Walkthrough)',
    summaryZh: '逐步演练唯余一格、宫内排除与唯一候选数',
    summaryEn: 'Step through Full House, Hidden Single, and Naked Single',
    supportsErrorToggle: false,
    steps: [
      {
        board: '530070000600195000098000060800060003400803001700020006060000280000419005000080079',
        notes: '',
        highlightCells: [{ row: 0, col: 0 }, { row: 1, col: 5 }, { row: 4, col: 4 }],
        targetCell: { row: 3, col: 4 },
        errorCells: [],
        textZh: '第 1 步：观察中心宫（第 5 宫）与数字 5：第 1 行和第 2 行已有 5，用行列交叉法排除周围格。',
        textEn: 'Step 1: Scan digit 5 across rows and columns to narrow down placements inside each 3×3 box.'
      },
      {
        board: '534678910672195348198342567859761423426853791713924856961537284287419635345286179',
        notes: '',
        highlightCells: [
          { row: 0, col: 0 }, { row: 0, col: 1 }, { row: 0, col: 2 },
          { row: 0, col: 3 }, { row: 0, col: 4 }, { row: 0, col: 5 },
          { row: 0, col: 6 }, { row: 0, col: 7 }
        ],
        targetCell: { row: 0, col: 8 },
        errorCells: [],
        textZh: '第 2 步（唯余一格 Full House）：第 1 行已填 8 个数字，只剩 R1C9 一格，缺失的数字必为 2。',
        textEn: 'Step 2 (Full House): Row 1 already has 8 digits filled, so the final cell R1C9 must be 2.'
      },
      {
        board: '534678912672195348198342567859761423426853791713924856961537284287419635345286179',
        notes: '',
        highlightCells: [{ row: 0, col: 8 }],
        targetCell: { row: 0, col: 8 },
        errorCells: [],
        textZh: '第 3 步：填入 2 后整行完成，实际对局中会触发水波纹高光动画与音效！',
        textEn: 'Step 3: Placing 2 completes the row and triggers a celebratory wave shimmer during gameplay!'
      },
      {
        board: '000260701680070090190004500820100040004602900050003028009300074040050036703018000',
        notes: '0,0,4;0,0,5;0,1,3;0,1,5;0,2,5;',
        highlightCells: [{ row: 0, col: 0 }, { row: 0, col: 1 }, { row: 0, col: 2 }],
        targetCell: { row: 0, col: 0 },
        errorCells: [],
        textZh: '第 4 步（隐性唯一数 Hidden Single）：在第 1 宫的草稿中，数字 4 只出现在 R1C1，因此该格必为 4。',
        textEn: 'Step 4 (Hidden Single): Among box 1 candidates, digit 4 only fits in R1C1, so R1C1 must be 4.'
      },
      {
        board: '400260701680070090190004500820100040004602900050003028009300074040050036703018000',
        notes: '0,1,3;0,2,5;',
        highlightCells: [{ row: 0, col: 1 }, { row: 0, col: 2 }],
        targetCell: { row: 0, col: 2 },
        errorCells: [],
        textZh: '第 5 步（唯一候选数 Naked Single）：填入 4 后自动清除同行同宫草稿，R1C3 仅剩唯一候选数 5。',
        textEn: 'Step 5 (Naked Single): Auto-erase removes peer notes, leaving 5 as the only candidate in R1C3.'
      },
      {
        board: '435269781682571493197834562826195347374682915951743628519326874248957136763418259',
        notes: '',
        highlightCells: [],
        targetCell: null,
        errorCells: [],
        textZh: '第 6 步：循环运用上述技巧即可解开所有简单与中等难度棋盘；遇到卡壳时还可开启「智能提示」逐步演示。',
        textEn: 'Step 6: Repeating these deductions solves Easy and Moderate boards; enable Advanced Hint for step-by-step guidance.'
      }
    ]
  },
  {
    id: 'naked_pairs',
    category: 'sudoku',
    titleZh: '显性数对 (Naked Pairs)',
    titleEn: 'Naked Pairs',
    summaryZh: '两格仅含相同两个候选数时，清除该单元其余格的这两个候选数',
    summaryEn: 'Two cells with the same two candidates eliminate them from peers',
    supportsErrorToggle: false,
    steps: [
      {
        board: '400000938032094100095300240370609004529001673604703090957008300003900400240030709',
        notes: '0,1,1;0,1,6;0,2,1;0,2,6;0,3,1;0,3,2;0,3,5;0,4,2;0,4,5;0,4,6;',
        highlightCells: [{ row: 0, col: 1 }, { row: 0, col: 2 }],
        targetCell: { row: 0, col: 3 },
        errorCells: [],
        textZh: '第 1 步：观察第 1 行的 R1C2 与 R1C3，两格都只包含候选数 {1, 6}，构成显性数对。',
        textEn: 'Step 1: Cells R1C2 and R1C3 both hold only {1, 6}, forming a Naked Pair in row 1.'
      },
      {
        board: '400000938032094100095300240370609004529001673604703090957008300003900400240030709',
        notes: '0,1,1;0,1,6;0,2,1;0,2,6;0,3,2;0,3,5;0,4,2;0,4,5;',
        highlightCells: [{ row: 0, col: 1 }, { row: 0, col: 2 }, { row: 0, col: 3 }, { row: 0, col: 4 }],
        targetCell: { row: 0, col: 4 },
        errorCells: [],
        textZh: '第 2 步：安全删去第 1 行其余格（R1C4、R1C5）中的候选数 1 与 6，立即缩小搜索空间！',
        textEn: 'Step 2: Eliminate 1 and 6 from all other cells in row 1 (R1C4 and R1C5) to unlock new singles!'
      }
    ]
  },
  {
    id: 'hidden_pairs',
    category: 'sudoku',
    titleZh: '隐性数对 (Hidden Pairs)',
    titleEn: 'Hidden Pairs',
    summaryZh: '两个候选数仅出现在同单元的相同两格，清除这两格的其余候选数',
    summaryEn: 'Two digits confined to the same two cells clear all other notes there',
    supportsErrorToggle: false,
    steps: [
      {
        board: '000000000904607000076804100309701080008000300050308702007502610000403208000000000',
        notes: '0,0,1;0,0,2;0,0,4;0,0,8;0,1,1;0,1,2;0,1,4;0,1,8;0,2,1;0,2,2;0,2,3;',
        highlightCells: [{ row: 0, col: 0 }, { row: 0, col: 1 }],
        targetCell: { row: 0, col: 0 },
        errorCells: [],
        textZh: '第 1 步：在第 1 宫中，数字 4 和 8 仅出现在 R1C1 与 R1C2 两格，即使这两格还混杂着 1、2 等草稿。',
        textEn: 'Step 1: In box 1, digits 4 and 8 appear only in R1C1 and R1C2 despite extra candidates 1 and 2.'
      },
      {
        board: '000000000904607000076804100309701080008000300050308702007502610000403208000000000',
        notes: '0,0,4;0,0,8;0,1,4;0,1,8;0,2,1;0,2,2;0,2,3;',
        highlightCells: [{ row: 0, col: 0 }, { row: 0, col: 1 }],
        targetCell: { row: 0, col: 1 },
        errorCells: [],
        textZh: '第 2 步：清除 R1C1 与 R1C2 中除 {4, 8} 以外的全部多余候选数，显露隐藏结构。',
        textEn: 'Step 2: Strip all other candidates from R1C1 and R1C2, leaving pure {4, 8}.'
      }
    ]
  },
  {
    id: 'toolbar',
    category: 'app',
    titleZh: '工具栏与多形态操作指南',
    titleEn: 'Toolbar & Multi-Device Guide',
    summaryZh: '先选数字、长按菜单、双指缩放与折叠屏/平板分栏',
    summaryEn: 'Digit-first input, long-press menus, zoom, and foldable/tablet layouts',
    supportsErrorToggle: false,
    steps: [
      {
        board: '530070000600195000098000060800060003400803001700020006060000280000419005000080079',
        notes: '0,2,1;0,2,2;0,2,4;',
        highlightCells: [{ row: 0, col: 2 }],
        targetCell: { row: 0, col: 2 },
        errorCells: [],
        textZh: '先选数字（默认）：轻点数字键锁定，再连续轻触空格填入；长按空格直接记草稿。长按「撤销」可重做，长按「草稿」可一键计算所有候选数。',
        textEn: 'Digit-first (default): lock a digit then tap cells to place, or long-press a cell for notes. Long-press Undo for Redo, and Notes to auto-compute all candidates.'
      },
      {
        board: '530070000600195000098000060800060003400803001700020006060000280000419005000080079',
        notes: '',
        highlightCells: [],
        targetCell: null,
        errorCells: [],
        textZh: '多形态适配：直板手机零滚动竖排；宽屏折叠（如 Pura X Max 1.4:1）与平板横屏自动左右分栏；半折悬停态避让横向折痕，上方棋盘下方键盘。',
        textEn: 'Adaptive layouts: zero-scroll portrait on phones, side-by-side split on wide foldables & landscape tablets, and crease-aware tabletop mode when half-folded.'
      }
    ]
  }
]

@Component
export struct LearnView {
  @Prop lang: ResolvedLang = 'zh'
  @StorageProp('uiTick') @Watch('onUiTick') uiTick: number = 0
  @State layout: AdaptiveLayoutPlan = sharedUi.layout
  @State palette: ThemePalette = sharedUi.palette
  onBack: () => void = () => {}

  @State @Watch('onUiTick') private tab: 'sudoku' | 'app' = 'sudoku'
  @State @Watch('onUiTick') private selectedId: string = 'rules'
  @State @Watch('onUiTick') private stepIdx: number = 0
  @State @Watch('onUiTick') private highlightErrors: boolean = true
  @State private tappedRow: number = -1
  @State private tappedCol: number = -1
  @State private boardRenderSeq: number = 0

  private lessonsForTab(): TutorialLesson[] {
    return TUTORIAL_LESSONS.filter((l: TutorialLesson): boolean => l.category === this.tab)
  }

  private currentLesson(): TutorialLesson {
    const list = this.lessonsForTab()
    return list.find((l: TutorialLesson): boolean => l.id === this.selectedId) ?? list[0]
  }

  private currentStep(lesson: TutorialLesson): InteractiveStep {
    const safe = Math.max(0, Math.min(this.stepIdx, lesson.steps.length - 1))
    return lesson.steps[safe]
  }

  private syncLive(): void {
    if (this.uiTick <= 0) return
    this.layout = sharedUi.layout
    this.palette = sharedUi.palette
  }

  private buildStepGrid(step: InteractiveStep): Cell[][] {
    const grid = decodeBoardToGrid(step.board, step.board, 9)
    if (this.highlightErrors) {
      for (let i = 0; i < step.errorCells.length; i++) {
        const ec = step.errorCells[i]
        grid[ec.row][ec.col].error = true
        grid[ec.row][ec.col].locked = false
      }
    }
    return grid
  }

  private stepNotes(step: InteractiveStep): Note[] {
    return decodeNotes(step.notes, 9)
  }

  private publishLearnPaint(): void {
    const lesson = this.currentLesson()
    const step = this.currentStep(lesson)
    const paint = new BoardPaint()
    paint.grid = this.buildStepGrid(step)
    paint.notes = this.stepNotes(step)
    paint.hintTarget = step.targetCell
    paint.hintHelpCells = step.highlightCells
    paint.palette = this.palette
    paint.zoomKey = `learn_${lesson.id}_${this.stepIdx}`
    publishBoardPaint('learn', paint)
  }

  private onUiTick(): void {
    this.syncLive()
    this.publishLearnPaint()
  }

  aboutToAppear(): void {
    this.onUiTick()
  }

  @Builder
  private buildLessonDetail() {
    Scroll() {
      Column({ space: 12 }) {
        Row() {
          Text(this.lang === 'zh' ? this.currentLesson().titleZh : this.currentLesson().titleEn)
            .fontSize(18)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.palette.onSurface)
            .layoutWeight(1)
          Text(`${this.stepIdx + 1} / ${this.currentLesson().steps.length}`)
            .fontSize(12)
            .fontWeight(FontWeight.Medium)
            .fontColor(this.palette.primary)
            .padding({ left: 8, right: 8, top: 3, bottom: 3 })
            .backgroundColor(this.palette.primaryContainer)
            .borderRadius(999)
        }
        .width('100%')

        CeramicBoard({
          slotId: 'learn',
          boardSize: Math.min(this.layout.detailWidth - 16, 360),
          gridSize: 9,
          sectionHeight: 3,
          sectionWidth: 3,
          renderVersion: this.boardRenderSeq + this.stepIdx * 10 + (this.highlightErrors ? 1 : 0) + this.uiTick,
          selectedRow: this.tappedRow,
          selectedCol: this.tappedCol,
          highlightDigit: 0,
          positionLines: true,
          crossHighlight: false,
          highlightIdentical: true,
          showNotes: true,
          paused: false,
          showSolution: false,
          zoomable: false,
          grid: this.buildStepGrid(this.currentStep(this.currentLesson())),
          solvedValues: [],
          notes: this.stepNotes(this.currentStep(this.currentLesson())),
          cages: [],
          hintTarget: this.currentStep(this.currentLesson()).targetCell,
          hintHelpCells: this.currentStep(this.currentLesson()).highlightCells,
          palette: this.palette,
          onCellTap: (r: number, c: number) => {
            this.tappedRow = r
            this.tappedCol = c
            this.boardRenderSeq++
          }
        })

        if (this.currentLesson().supportsErrorToggle) {
          Row() {
            Text(t('实时高亮冲突错误格', 'Highlight rule violations', this.lang))
              .fontSize(14)
              .fontColor(this.palette.onSurface)
              .layoutWeight(1)
            Toggle({ type: ToggleType.Switch, isOn: this.highlightErrors })
              .selectedColor(this.palette.primary)
              .onChange((v: boolean) => {
                this.highlightErrors = v
                this.boardRenderSeq++
              })
          }
          .width('100%')
          .padding({ left: 14, right: 14, top: 10, bottom: 10 })
          .backgroundColor(this.palette.surfaceCard)
          .borderRadius(12)

        }

        Text(this.lang === 'zh' ? this.currentStep(this.currentLesson()).textZh : this.currentStep(this.currentLesson()).textEn)
          .fontSize(14)
          .lineHeight(21)
          .fontColor(this.palette.onSurface)
          .width('100%')
          .padding(14)
          .backgroundColor(this.palette.surfaceCard)
          .borderRadius(20)


        if (this.currentLesson().steps.length > 1) {
          Row({ space: 10 }) {
            Button(t('上一步', 'Previous', this.lang))
              .layoutWeight(1)
              .height(42)
              .fontColor(this.palette.onSurface)
              .backgroundColor(this.palette.surfaceLow)
              .borderRadius(12)
              .enabled(this.stepIdx > 0)
              .opacity(this.stepIdx > 0 ? 1.0 : 0.4)
              .onClick(() => {
                if (this.stepIdx > 0) {
                  this.stepIdx--
                  this.tappedRow = -1
                  this.tappedCol = -1
                  this.boardRenderSeq++
                }
              })
            Button(t('下一步', 'Next', this.lang))
              .layoutWeight(1)
              .height(42)
              .fontColor(this.palette.onPrimary)
              .backgroundColor(this.palette.primary)
              .borderRadius(12)
              .enabled(this.stepIdx < this.currentLesson().steps.length - 1)
              .opacity(this.stepIdx < this.currentLesson().steps.length - 1 ? 1.0 : 0.4)
              .onClick(() => {
                if (this.stepIdx < this.currentLesson().steps.length - 1) {
                  this.stepIdx++
                  this.tappedRow = -1
                  this.tappedCol = -1
                  this.boardRenderSeq++
                }
              })
          }
          .width('100%')
        }
      }
      .width('100%')
      .alignItems(HorizontalAlign.Center)
      .padding({ bottom: 20 })
    }
    .width('100%')
    .height('100%').align(Alignment.Top)
    .scrollBar(BarState.Off)
  }

  build() {
    Column({ space: 10 }) {
      Row({ space: 10 }) {
        Text(t('解题教学', 'Learn', this.lang))
          .height(56).fontSize(28).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).fontWeight(FontWeight.Bold).fontColor(this.palette.onSurface).layoutWeight(1)
      }
      .width('100%')

      Row({ space: 8 }) {
        Text(t('数独技巧', 'Sudoku Techniques', this.lang))
          .layoutWeight(1).height(40).textAlign(TextAlign.Center).fontSize(13).fontWeight(FontWeight.Medium)
          .fontColor(this.tab === 'sudoku' ? this.palette.onPrimary : this.palette.onSurface)
          .backgroundColor(this.tab === 'sudoku' ? this.palette.primary : this.palette.surfaceCard)
          .borderRadius(10)
          .onClick(() => {
            this.tab = 'sudoku'
            this.selectedId = 'rules'
            this.stepIdx = 0
            this.boardRenderSeq++
          })
        Text(t('应用操作', 'App Guide', this.lang))
          .layoutWeight(1).height(40).textAlign(TextAlign.Center).fontSize(13).fontWeight(FontWeight.Medium)
          .fontColor(this.tab === 'app' ? this.palette.onPrimary : this.palette.onSurface)
          .backgroundColor(this.tab === 'app' ? this.palette.primary : this.palette.surfaceCard)
          .borderRadius(10)
          .onClick(() => {
            this.tab = 'app'
            this.selectedId = 'toolbar'
            this.stepIdx = 0
            this.boardRenderSeq++
          })
      }
      .width('100%')

      if (this.layout.useMasterDetail) {
        Row({ space: this.layout.paneGap }) {
          Scroll() {
            Column({ space: 8 }) {
            ForEach(this.lessonsForTab(), (lesson: TutorialLesson) => {
              Column({ space: 3 }) {
                Text(this.lang === 'zh' ? lesson.titleZh : lesson.titleEn)
                  .fontSize(15).fontWeight(FontWeight.Bold).fontColor(this.palette.onSurface)
                Text(this.lang === 'zh' ? lesson.summaryZh : lesson.summaryEn)
                  .fontSize(12).fontColor(this.palette.onSurfaceMuted)
              }
              .width('100%').padding(14).alignItems(HorizontalAlign.Start)
              .backgroundColor(this.currentLesson().id === lesson.id ? this.palette.primaryContainer : this.palette.surfaceCard)
              .borderRadius(20)
              .onClick(() => {
                this.selectedId = lesson.id
                this.stepIdx = 0
                this.boardRenderSeq++
              })
            }, (l: TutorialLesson) => `lt_${l.id}`)
            }.width('100%')
          }
          .width(this.layout.masterWidth).height('100%').scrollBar(BarState.Off).align(Alignment.Top)

          Column() {
            this.buildLessonDetail()
          }
          .width(this.layout.detailWidth).height('100%')
        }
        .width('100%').layoutWeight(1)
      } else {
        Scroll() {
          Row({ space: 8 }) {
            ForEach(this.lessonsForTab(), (lesson: TutorialLesson) => {
              Text(this.lang === 'zh' ? lesson.titleZh : lesson.titleEn)
                .fontSize(12).fontWeight(FontWeight.Medium)
                .fontColor(this.currentLesson().id === lesson.id ? this.palette.onPrimary : this.palette.onSurface)
                .padding({ left: 12, right: 12, top: 7, bottom: 7 }).constraintSize({ minHeight: 40, minWidth: 40 })
                .backgroundColor(this.currentLesson().id === lesson.id ? this.palette.primary : this.palette.surfaceCard)
                .borderRadius(999)
                .onClick(() => {
                  this.selectedId = lesson.id
                  this.stepIdx = 0
                  this.boardRenderSeq++
                })
            }, (l: TutorialLesson) => `lc_${l.id}`)
          }
        }
        .scrollable(ScrollDirection.Horizontal).scrollBar(BarState.Off).width('100%')

        Column() {
          this.buildLessonDetail()
        }
        .width('100%').layoutWeight(1)
      }
    }
    .width('100%')
    .height('100%')
    .constraintSize({ maxWidth: this.layout.contentMaxWidth })
    .padding({ left: this.layout.pagePaddingH, right: this.layout.pagePaddingH, top: 6, bottom: 12 })
  }
}

@Component
export struct MoreView {
  @Prop lang: ResolvedLang = 'zh'
  @Prop layout: AdaptiveLayoutPlan = sharedUi.layout
  @Prop palette: ThemePalette = sharedUi.palette
  onOpenSettings: () => void = () => {}
  onOpenBackup: () => void = () => {}
  onOpenAccount: () => void = () => {}
  onOpenHistory: () => void = () => {}
  onOpenLeaderboard: () => void = () => {}
  onOpenAbout: () => void = () => {}

  @Builder
  private item(glyph: Resource, title: string, info: string, action: () => void) {
    Button({ type: ButtonType.Normal }) {
      Row({ space: 14 }) {
        SymbolGlyph(glyph).fontSize(22).fontColor([this.palette.primary])
        Column({ space: 4 }) {
          Text(title).fontSize(16).fontWeight(FontWeight.Medium).fontColor(this.palette.onSurface)
          Text(info).fontSize(13).fontColor(this.palette.onSurfaceMuted)
        }.alignItems(HorizontalAlign.Start).layoutWeight(1)
        SymbolGlyph($r('sys.symbol.chevron_forward')).fontSize(15).fontColor([this.palette.onSurfaceMuted])
      }.width('100%').padding(16)
    }
    .width('100%').backgroundColor(Color.Transparent).accessibilityText(title).onClick(action)
  }

  @Builder
  private playerGroup() {
    Column() {
      this.item($r('sys.symbol.person'), t('账号与云同步', 'Account and sync', this.lang),
        t('管理登录和云端存档', 'Sign in and sync your games', this.lang), () => { this.onOpenAccount() })
      Divider().color(this.palette.outlineSoft).margin({ left: 52, right: 16 })
      this.item($r('sys.symbol.arrow_counterclockwise_clock'), t('对局历史', 'History', this.lang),
        t('回顾棋盘、续局和导出', 'Review, resume or export puzzles', this.lang), () => { this.onOpenHistory() })
      Divider().color(this.palette.outlineSoft).margin({ left: 52, right: 16 })
      this.item($r('sys.symbol.star_trophy'), t('全球排行榜', 'Leaderboards', this.lang),
        t('每日挑战、竞速和连胜', 'Daily, fastest and streaks', this.lang), () => { this.onOpenLeaderboard() })
    }.width('100%').borderRadius(20).backgroundColor(this.palette.surfaceCard).clip(true)
  }

  @Builder
  private appGroup() {
    Column() {
      this.item($r('sys.symbol.gearshape'), t('设置', 'Settings', this.lang),
        t('外观、玩法、辅助和语言', 'Appearance, gameplay and language', this.lang), () => { this.onOpenSettings() })
      Divider().color(this.palette.outlineSoft).margin({ left: 52, right: 16 })
      this.item($r('sys.symbol.archivebox'), t('本地备份与恢复', 'Backup and restore', this.lang),
        t('可与安卓版互通的 JSON 备份', 'Android-compatible JSON backups', this.lang), () => { this.onOpenBackup() })
      Divider().color(this.palette.outlineSoft).margin({ left: 52, right: 16 })
      this.item($r('sys.symbol.info_circle'), t('关于 LibreSudoku', 'About LibreSudoku', this.lang),
        'v2.0.2 (22) · GPL-3.0', () => { this.onOpenAbout() })
    }.width('100%').borderRadius(20).backgroundColor(this.palette.surfaceCard).clip(true)
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text(t('更多', 'More', this.lang))
          .fontSize(28).fontWeight(FontWeight.Bold).fontColor(this.palette.onSurface).width('100%').height(56)
        if (this.layout.useMasterDetail) {
          Row({ space: this.layout.paneGap }) {
            Column() { this.playerGroup() }.width(this.layout.masterWidth)
            Column() { this.appGroup() }.width(this.layout.detailWidth)
          }.alignItems(VerticalAlign.Top).width('100%')
        } else {
          this.playerGroup()
          this.appGroup()
        }
      }
      .width('100%').constraintSize({ maxWidth: this.layout.contentMaxWidth })
      .padding({ left: this.layout.pagePaddingH, right: this.layout.pagePaddingH, top: 8, bottom: 20 })
    }
    .width('100%').height('100%').align(Alignment.Top).scrollBar(BarState.Off)
  }
}

@Component
export struct BackupView {
  @Prop lang: ResolvedLang = 'zh'
  @Prop lastBackupAt: number | null = null
  @Prop dateFormat: string = ''
  @StorageProp('uiTick') @Watch('onUiTick') uiTick: number = 0
  @State layout: AdaptiveLayoutPlan = sharedUi.layout
  @State palette: ThemePalette = sharedUi.palette

  onBack: () => void = () => {}
  onExportBackup: (includeSettings: boolean) => Promise<void> = async () => {}
  onRestoreBackup: (restoreSettings: boolean) => Promise<string | null> = async () => null
  onCopyError: (text: string) => void = () => {}

  @State private includeSettingsExport: boolean = true
  @State private restoreSettingsImport: boolean = true
  @State private busy: boolean = false
  @State private showRestoreConfirm: boolean = false
  @State private restoreErrorDetail: string = ''

  private onUiTick(): void {
    if (this.uiTick <= 0) return
    this.layout = sharedUi.layout
    this.palette = sharedUi.palette
  }

  aboutToDisappear(): void {
    clearBackHandler('backup')
  }

  aboutToAppear(): void {
    setBackHandler('backup', (overlayOnly: boolean): boolean => {
      if (this.showRestoreConfirm) this.showRestoreConfirm = false
      else if (this.restoreErrorDetail.length > 0) this.restoreErrorDetail = ''
      else return false
      return true
    })
    this.onUiTick()
  }

  build() {
    Stack() {
      Column({ space: 14 }) {
        Row({ space: 10 }) {
          IconAction({ label: t('返回', 'Back', this.lang), tint: this.palette.onSurface, onPress: () => { this.onBack() } })
          Text(t('本地备份与恢复', 'Backup & Restore', this.lang))
            .fontSize(22).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).fontWeight(FontWeight.Bold).fontColor(this.palette.onSurface).layoutWeight(1)
        }
        .width('100%')

        Scroll() {
          Column({ space: 12 }) {
            Text(t(`上次本地备份：${formatTimestamp(this.lastBackupAt, this.dateFormat, this.lang)}`, `Last local backup: ${formatTimestamp(this.lastBackupAt, this.dateFormat, this.lang)}`, this.lang))
              .fontSize(13).fontColor(this.palette.onSurfaceMuted).width('100%')

            Row() {
              Text(t('备份中包含应用设置', 'Include app settings in backup', this.lang))
                .fontSize(14).fontColor(this.palette.onSurface).layoutWeight(1)
              Toggle({ type: ToggleType.Switch, isOn: this.includeSettingsExport })
                .selectedColor(this.palette.primary)
                .onChange((v: boolean) => { this.includeSettingsExport = v })
            }
            .width('100%')

            Button(t('导出 JSON 备份文件', 'Create Backup (JSON)', this.lang))
              .width('100%').height(46).fontColor(this.palette.onPrimary).backgroundColor(this.palette.primary).borderRadius(12)
              .enabled(!this.busy)
              .onClick(async () => {
                this.busy = true
                try {
                  await this.onExportBackup(this.includeSettingsExport)
                } finally {
                  this.busy = false
                }
              })

            Divider().color(this.palette.outlineSoft).margin({ top: 6, bottom: 6 })

            Row() {
              Text(t('恢复时同时覆盖应用设置', 'Also restore settings from backup', this.lang))
                .fontSize(14).fontColor(this.palette.onSurface).layoutWeight(1)
              Toggle({ type: ToggleType.Switch, isOn: this.restoreSettingsImport })
                .selectedColor(this.palette.primary)
                .onChange((v: boolean) => { this.restoreSettingsImport = v })
            }
            .width('100%')

            Button(t('从 JSON 备份恢复（覆盖当前数据）', 'Restore from Backup JSON', this.lang))
              .width('100%').height(46).fontColor(this.palette.onPrimaryContainer).backgroundColor(this.palette.primaryContainer).borderRadius(12)
              .enabled(!this.busy)
              .onClick(() => { this.showRestoreConfirm = true })
          }
          .width('100%')
          .constraintSize({ maxWidth: 540 })
          .padding(18)
          .backgroundColor(this.palette.surfaceCard)
          .borderRadius(22)

        }.width('100%').layoutWeight(1).align(Alignment.Top).scrollBar(BarState.Off)
      }
      .width('100%')
      .height('100%')
      .alignItems(HorizontalAlign.Center)
      .padding({ left: this.layout.pagePaddingH, right: this.layout.pagePaddingH, top: 6, bottom: 12 })

      if (this.showRestoreConfirm) {
        Stack({ alignContent: Alignment.Center }) {
          Column().width('100%').height('100%').backgroundColor(this.palette.dialogMask).onClick(() => { this.showRestoreConfirm = false })
          Column({ space: 12 }) {
            Text(t('确认从备份恢复？', 'Restore from backup?', this.lang))
              .fontSize(17).fontWeight(FontWeight.Bold).fontColor(this.palette.onSurface)
            Text(t('此操作将用备份文件内容覆盖本机所有棋盘、历史记录、文件夹与统计数据。建议先导出当前备份。', 'This will replace all local boards, history, folders, and records with the selected backup file.', this.lang))
              .fontSize(13).lineHeight(19).fontColor(this.palette.onSurfaceMuted)
            Row({ space: 10 }) {
              Button(t('取消', 'Cancel', this.lang))
                .layoutWeight(1).fontColor(this.palette.onSurface).backgroundColor(this.palette.surfaceLow)
                .onClick(() => { this.showRestoreConfirm = false })
              Button(t('选择文件并恢复', 'Pick & Restore', this.lang))
                .layoutWeight(1).fontColor(this.palette.onPrimary).backgroundColor(this.palette.primary)
                .onClick(async () => {
                  this.showRestoreConfirm = false
                  this.busy = true
                  try {
                    const err = await this.onRestoreBackup(this.restoreSettingsImport)
                    if (err) this.restoreErrorDetail = err
                  } finally {
                    this.busy = false
                  }
                })
            }.width('100%')
          }
          .width('86%').constraintSize({ maxWidth: 380 }).padding(20)
          .backgroundColor(this.palette.surfaceCard).borderRadius(22)
        }
        .width('100%').height('100%')
      }

      if (this.restoreErrorDetail.length > 0) {
        Stack({ alignContent: Alignment.Center }) {
          Column().width('100%').height('100%').backgroundColor(this.palette.dialogMask).onClick(() => { this.restoreErrorDetail = '' })
          Column({ space: 12 }) {
            Text(t('备份恢复失败', 'Backup Restore Failed', this.lang))
              .fontSize(17).fontWeight(FontWeight.Bold).fontColor(this.palette.error)
            Text(this.restoreErrorDetail)
              .fontSize(12).fontColor(this.palette.onSurfaceMuted).width('100%')
              .padding(10).backgroundColor(this.palette.surfaceLow).borderRadius(10)
            Row({ space: 10 }) {
              Button(t('复制详情', 'Copy Error', this.lang))
                .layoutWeight(1).fontColor(this.palette.onSurface).backgroundColor(this.palette.surfaceLow)
                .onClick(() => { this.onCopyError(this.restoreErrorDetail) })
              Button(t('关闭', 'Close', this.lang))
                .layoutWeight(1).fontColor(this.palette.onPrimary).backgroundColor(this.palette.primary)
                .onClick(() => { this.restoreErrorDetail = '' })
            }.width('100%')
          }
          .width('86%').constraintSize({ maxWidth: 400 }).padding(20)
          .backgroundColor(this.palette.surfaceCard).borderRadius(22)
        }
        .width('100%').height('100%')
      }
    }
    .width('100%').height('100%')
  }
}

@Component
export struct AboutView {
  @Prop lang: ResolvedLang = 'zh'
  @StorageProp('uiTick') @Watch('onUiTick') uiTick: number = 0
  @State layout: AdaptiveLayoutPlan = sharedUi.layout
  @State palette: ThemePalette = sharedUi.palette

  onBack: () => void = () => {}
  onOpenUrl: (url: string) => void = () => {}
  @State private showLicenses: boolean = false

  private onUiTick(): void {
    if (this.uiTick <= 0) return
    this.layout = sharedUi.layout
    this.palette = sharedUi.palette
  }

  aboutToDisappear(): void {
    clearBackHandler('about')
  }

  aboutToAppear(): void {
    setBackHandler('about', (overlayOnly: boolean): boolean => {
      if (!this.showLicenses) return false
      this.showLicenses = false
      return true
    })
    this.onUiTick()
  }

  build() {
    Stack() {
      Column({ space: 14 }) {
        Row({ space: 10 }) {
          IconAction({ label: t('返回', 'Back', this.lang), tint: this.palette.onSurface, onPress: () => { this.onBack() } })
          Text(t('关于', 'About', this.lang))
            .fontSize(22).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).fontWeight(FontWeight.Bold).fontColor(this.palette.onSurface).layoutWeight(1)
        }
        .width('100%')

        Scroll() {
          Column({ space: 14 }) {
            Column({ space: 6 }) {
              Text('LibreSudoku')
                .fontSize(24).fontWeight(FontWeight.Bold).fontColor(this.palette.onSurface)
              Text('HarmonyOS · v2.0.2 (22)')
                .fontSize(13).fontColor(this.palette.primary)
              Text(t(
                '离线优先、无广告、无追踪的开源数独应用。原生适配鸿蒙直板手机、折叠屏（含宽屏与半折叠悬停）和平板。',
                'Free, offline-first open-source Sudoku natively crafted for HarmonyOS phones, foldables, and tablets.',
                this.lang
              ))
                .fontSize(13).lineHeight(20).textAlign(TextAlign.Center).fontColor(this.palette.onSurfaceMuted)
            }
            .width('100%').padding(20).alignItems(HorizontalAlign.Center)
            .backgroundColor(this.palette.surfaceCard).borderRadius(22)

            Column({ space: 10 }) {
              Text(t('项目链接与致谢', 'Links & Credits', this.lang))
                .fontSize(15).fontWeight(FontWeight.Bold).fontColor(this.palette.onSurface).width('100%')
              Button('GitHub · ximing/LibreSudoku')
                .width('100%').height(42).fontColor(this.palette.onPrimaryContainer).backgroundColor(this.palette.primaryContainer).borderRadius(11)
                .onClick(() => { this.onOpenUrl('https://github.com/ximing/LibreSudoku') })
              Button(t('参与翻译 · Hosted Weblate', 'Translate on Weblate', this.lang))
                .width('100%').height(42).fontColor(this.palette.onSurface).backgroundColor(this.palette.surfaceLow).borderRadius(11)
                .onClick(() => { this.onOpenUrl('https://hosted.weblate.org/engage/libresudoku/') })
              Button(t('开源许可证与致谢列表', 'Open Source Licenses', this.lang))
                .width('100%').height(42).fontColor(this.palette.onSurface).backgroundColor(this.palette.surfaceLow).borderRadius(11)
                .onClick(() => { this.showLicenses = true })
            }
            .width('100%').padding(16)
            .backgroundColor(this.palette.surfaceCard).borderRadius(22)
          }
          .width('100%').constraintSize({ maxWidth: 540 }).padding({ bottom: 20 })
        }
        .width('100%').layoutWeight(1).scrollBar(BarState.Off)
      }
      .width('100%')
      .height('100%')
      .alignItems(HorizontalAlign.Center)
      .padding({ left: this.layout.pagePaddingH, right: this.layout.pagePaddingH, top: 6, bottom: 12 })

      if (this.showLicenses) {
        Stack({ alignContent: Alignment.Center }) {
          Column().width('100%').height('100%').backgroundColor(this.palette.dialogMask).onClick(() => { this.showLicenses = false })
          Column({ space: 12 }) {
            Text(t('开源许可证与致谢', 'Open Source Licenses', this.lang))
              .fontSize(17).fontWeight(FontWeight.Bold).fontColor(this.palette.onSurface)
            Text(
              '• LibreSudoku — GNU GPL v3.0\n' +
              '• kaajjo/Libre-Sudoku (Upstream Android app) — GNU GPL v3.0\n' +
              '• QQWing by Stephen Ostermiller — GNU GPL v2+\n' +
              '• Open Sudoku XML format — GNU GPL v3.0\n' +
              '• HoDoKu scoring inspiration — GNU GPL v3.0\n' +
              '• Zero third-party runtime dependencies in HarmonyOS client'
            )
              .fontSize(13).lineHeight(20).fontColor(this.palette.onSurfaceMuted).width('100%')
            Button(t('关闭', 'Close', this.lang))
              .width('100%').height(40).fontColor(this.palette.onPrimary).backgroundColor(this.palette.primary).borderRadius(10)
              .onClick(() => { this.showLicenses = false })
          }
          .width('86%').constraintSize({ maxWidth: 420 }).padding(20)
          .backgroundColor(this.palette.surfaceCard).borderRadius(22)
        }
        .width('100%').height('100%')
      }
    }
    .width('100%').height('100%')
  }
}
