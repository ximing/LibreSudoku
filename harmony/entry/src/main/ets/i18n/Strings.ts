import { AdvancedHintData, AdvancedHintKind, AppLangCode, GameDifficulty, GameType, PaletteStyle } from '../core/Types'

export type ResolvedLang = 'zh' | 'en'

export function resolveLang(code: AppLangCode, systemIsZh: boolean): ResolvedLang {
  if (code === 'zh') return 'zh'
  if (code === 'en') return 'en'
  return systemIsZh ? 'zh' : 'en'
}

export function t(zh: string, en: string, lang: ResolvedLang): string {
  return lang === 'zh' ? zh : en
}

export function gameTypeLabel(type: GameType, lang: ResolvedLang): string {
  switch (type) {
    case GameType.Default6x6:
      return t('经典 6×6', 'Classic 6×6', lang)
    case GameType.Default9x9:
      return t('经典 9×9', 'Classic 9×9', lang)
    case GameType.Default12x12:
      return t('经典 12×12', 'Classic 12×12', lang)
    case GameType.Killer6x6:
      return t('杀手 6×6', 'Killer 6×6', lang)
    case GameType.Killer9x9:
      return t('杀手 9×9', 'Killer 9×9', lang)
    case GameType.Killer12x12:
      return t('杀手 12×12', 'Killer 12×12', lang)
    default:
      return t('全部棋盘', 'All Boards', lang)
  }
}

export function difficultyLabel(diff: GameDifficulty, lang: ResolvedLang): string {
  switch (diff) {
    case GameDifficulty.Simple:
      return t('入门', 'Simple', lang)
    case GameDifficulty.Easy:
      return t('简单', 'Easy', lang)
    case GameDifficulty.Moderate:
      return t('中等', 'Moderate', lang)
    case GameDifficulty.Hard:
      return t('困难', 'Hard', lang)
    case GameDifficulty.Challenge:
      return t('挑战', 'Extreme', lang)
    case GameDifficulty.Custom:
      return t('自定义', 'Custom', lang)
    default:
      return t('全部难度', 'All Difficulties', lang)
  }
}

export function paletteStyleLabel(style: PaletteStyle, lang: ResolvedLang): string {
  switch (style) {
    case PaletteStyle.TonalSpot:
      return t('柔和色阶 (TonalSpot)', 'TonalSpot', lang)
    case PaletteStyle.Neutral:
      return t('中性灰调 (Neutral)', 'Neutral', lang)
    case PaletteStyle.Vibrant:
      return t('鲜明色彩 (Vibrant)', 'Vibrant', lang)
    case PaletteStyle.Expressive:
      return t('表现力 (Expressive)', 'Expressive', lang)
    case PaletteStyle.Rainbow:
      return t('彩虹 (Rainbow)', 'Rainbow', lang)
    case PaletteStyle.FruitSalad:
      return t('果盘 (FruitSalad)', 'FruitSalad', lang)
    case PaletteStyle.Monochrome:
      return t('单色极简 (Monochrome)', 'Monochrome', lang)
    case PaletteStyle.Fidelity:
      return t('忠实原色 (Fidelity)', 'Fidelity', lang)
    case PaletteStyle.Content:
      return t('内容适配 (Content)', 'Content', lang)
    default:
      return 'TonalSpot'
  }
}

export function advancedHintTitle(kind: AdvancedHintKind, lang: ResolvedLang): string {
  switch (kind) {
    case AdvancedHintKind.WrongValue:
      return t('发现错误数字', 'Wrong Value Detected', lang)
    case AdvancedHintKind.FullHouse:
      return t('唯余一格 (Full House)', 'Full House', lang)
    case AdvancedHintKind.NakedSingle:
      return t('唯一候选数 (Naked Single)', 'Naked Single', lang)
    case AdvancedHintKind.HiddenSingle:
      return t('隐性唯一数 (Hidden Single)', 'Hidden Single', lang)
  }
}

export function advancedHintDescription(hint: AdvancedHintData, lang: ResolvedLang): string {
  const r = hint.targetCell.row + 1
  const c = hint.targetCell.col + 1
  const val = hint.targetValue.toString(13).toUpperCase()
  const unitName =
    hint.unitKind === 'row'
      ? t(`第 ${hint.unitIndex + 1} 行`, `row ${hint.unitIndex + 1}`, lang)
      : hint.unitKind === 'col'
        ? t(`第 ${hint.unitIndex + 1} 列`, `column ${hint.unitIndex + 1}`, lang)
        : t(`第 ${hint.unitIndex + 1} 宫`, `box ${hint.unitIndex + 1}`, lang)

  switch (hint.kind) {
    case AdvancedHintKind.WrongValue:
      return t(
        `第 ${r} 行第 ${c} 列填入的 ${val} 不正确，点击「应用」清除此格。`,
        `Digit ${val} at R${r}C${c} is incorrect. Tap Apply to clear it.`,
        lang
      )
    case AdvancedHintKind.FullHouse:
      return t(
        `${unitName}只剩第 ${r} 行第 ${c} 列一格未填，唯一缺失的数字是 ${val}。`,
        `R${r}C${c} is the last empty cell in ${unitName}, so it must be ${val}.`,
        lang
      )
    case AdvancedHintKind.NakedSingle:
      return t(
        `结合同行、同列与同宫已有数字，第 ${r} 行第 ${c} 列仅剩唯一候选数 ${val}。`,
        `All other digits are eliminated by peers, leaving ${val} as the only candidate at R${r}C${c}.`,
        lang
      )
    case AdvancedHintKind.HiddenSingle:
      return t(
        `在${unitName}中，数字 ${val} 只能填入第 ${r} 行第 ${c} 列。`,
        `In ${unitName}, digit ${val} can only fit in R${r}C${c}.`,
        lang
      )
  }
}

export function formatTimestamp(epochSec: number | null, dateFormat: string, lang: ResolvedLang): string {
  if (!epochSec || epochSec <= 0) return t('从未', 'Never', lang)
  const dt = new Date(epochSec * 1000)
  const yyyy = dt.getFullYear().toString()
  const yy = yyyy.slice(2)
  const month = (dt.getMonth() + 1).toString().padStart(2, '0')
  const day = dt.getDate().toString().padStart(2, '0')
  const hours = dt.getHours().toString().padStart(2, '0')
  const minutes = dt.getMinutes().toString().padStart(2, '0')
  const seconds = dt.getSeconds().toString().padStart(2, '0')
  const fallback = lang === 'zh' ? 'yyyy/MM/dd HH:mm' : 'yyyy-MM-dd HH:mm'
  let pattern = dateFormat && /[yMdHhms]/.test(dateFormat) ? dateFormat : fallback
  if (!/HH|hh/.test(pattern)) pattern = `${pattern} HH:mm`
  return pattern.replace(/yyyy|yy|MM|dd|HH|hh|mm|ss/g, (token: string): string => {
    if (token === 'yyyy') return yyyy
    if (token === 'yy') return yy
    if (token === 'MM') return month
    if (token === 'dd') return day
    if (token === 'HH' || token === 'hh') return hours
    if (token === 'mm') return minutes
    return seconds
  })
}

export function formatRelativeTime(epochSec: number | null, lang: ResolvedLang, nowSec?: number): string {
  if (!epochSec || epochSec <= 0) return t('刚刚', 'Just now', lang)
  const now = nowSec ?? Math.floor(Date.now() / 1000)
  const diff = Math.max(0, now - epochSec)
  if (diff < 60) return t('刚刚', 'Just now', lang)
  if (diff < 3600) {
    const m = Math.floor(diff / 60)
    return t(`${m} 分钟前`, `${m}m ago`, lang)
  }
  if (diff < 86400) {
    const h = Math.floor(diff / 3600)
    return t(`${h} 小时前`, `${h}h ago`, lang)
  }
  const d = Math.floor(diff / 86400)
  return t(`${d} 天前`, `${d}d ago`, lang)
}
