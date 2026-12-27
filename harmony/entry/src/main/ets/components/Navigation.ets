import { RAIL_WIDTH } from '../core/Viewport'
import { ResolvedLang, t } from '../i18n/Strings'
import { ThemePalette } from '../theme/Palette'
import { sharedUi } from '../ui/LiveModel'

export type MainTab = 'home' | 'folders' | 'learn' | 'statistics' | 'more'
export const MAIN_TABS: MainTab[] = ['home', 'folders', 'learn', 'statistics', 'more']

@Component
export struct IconAction {
  @Prop glyph: Resource = $r('sys.symbol.chevron_backward')
  @Prop label: string = ''
  @Prop tint: string = ''
  @Prop hitSize: number = 44
  @Prop fill: string = '#00000000'
  onPress: () => void = () => {}

  build() {
    Button({ type: ButtonType.Circle }) {
      SymbolGlyph(this.glyph)
        .fontSize(21)
        .fontColor([this.tint])
    }
    .width(this.hitSize)
    .height(this.hitSize)
    .backgroundColor(this.fill)
    .accessibilityText(this.label)
    .onClick(() => { this.onPress() })
  }
}

@Component
export struct PrimaryTabs {
  @Prop active: string = 'home'
  @Prop vertical: boolean = false
  @Prop lang: ResolvedLang = 'zh'
  @Prop palette: ThemePalette = sharedUi.palette
  onSelect: (tab: MainTab) => void = () => {}

  private title(tab: MainTab): string {
    switch (tab) {
      case 'home': return t('游戏', 'Play', this.lang)
      case 'folders': return t('题库', 'Library', this.lang)
      case 'learn': return t('教学', 'Learn', this.lang)
      case 'statistics': return t('统计', 'Stats', this.lang)
      case 'more': return t('更多', 'More', this.lang)
    }
  }

  private icon(tab: MainTab): Resource {
    switch (tab) {
      case 'home': return this.active === tab ? $r('sys.symbol.house_fill') : $r('sys.symbol.house')
      case 'folders': return this.active === tab ? $r('sys.symbol.folder_fill') : $r('sys.symbol.folder')
      case 'learn': return this.active === tab ? $r('sys.symbol.book_pages_fill') : $r('sys.symbol.book_pages')
      case 'statistics': return this.active === tab ? $r('sys.symbol.ranking_fill') : $r('sys.symbol.ranking')
      case 'more': return $r('sys.symbol.more')
    }
  }

  @Builder
  private tabButton(tab: MainTab) {
    Button({ type: ButtonType.Normal }) {
      Column({ space: 3 }) {
        SymbolGlyph(this.icon(tab))
          .fontSize(23)
          .fontColor([this.active === tab ? this.palette.primary : this.palette.onSurfaceMuted])
        Text(this.title(tab))
          .fontSize(this.vertical ? 12 : 11)
          .maxLines(1)
          .fontWeight(this.active === tab ? FontWeight.Medium : FontWeight.Regular)
          .fontColor(this.active === tab ? this.palette.primary : this.palette.onSurfaceMuted)
      }
      .width('100%')
      .justifyContent(FlexAlign.Center)
    }
    .width('100%')
    .height(this.vertical ? 64 : 56)
    .borderRadius(20)
    .backgroundColor(this.vertical && this.active === tab ? this.palette.primaryContainer : Color.Transparent)
    .accessibilityText(this.title(tab))
    .accessibilityDescription(this.active === tab ? t('已选中', 'Selected', this.lang) : '')
    .onClick(() => { this.onSelect(tab) })
  }

  build() {
    if (this.vertical) {
      Column({ space: 6 }) {
        ForEach(MAIN_TABS, (tab: MainTab) => {
          this.tabButton(tab)
        }, (tab: MainTab) => tab)
      }
      .width(RAIL_WIDTH).height('100%').padding({ left: 8, right: 8 })
      .backgroundColor(this.palette.surfaceCard)
      .justifyContent(FlexAlign.Center)
    } else {
      Row() {
        ForEach(MAIN_TABS, (tab: MainTab) => {
          Column() {
            this.tabButton(tab)
          }.layoutWeight(1)
        }, (tab: MainTab) => tab)
      }
      .width('100%').height(60).padding({ left: 8, right: 8 })
      .backgroundColor(this.palette.surfaceCard)
    }
  }
}
