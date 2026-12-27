import { AppSettings, DarkThemeMode, PaletteStyle } from '../core/Types'

export interface SeedColorPreset {
  id: string
  labelZh: string
  labelEn: string
  hex: string
}

export const SEED_COLOR_PRESETS: SeedColorPreset[] = [
  { id: 'green', labelZh: '翡翠绿', labelEn: 'Green', hex: '#2E7D4F' },
  { id: 'peach', labelZh: '珊瑚桃', labelEn: 'Peach', hex: '#C64B3C' },
  { id: 'yellow', labelZh: '琥珀黄', labelEn: 'Yellow', hex: '#B47C1A' },
  { id: 'blue', labelZh: '钴蓝', labelEn: 'Blue', hex: '#2C63B8' },
  { id: 'orange', labelZh: '赤陶橙', labelEn: 'Orange', hex: '#C97820' },
  { id: 'cyan', labelZh: '青瓷', labelEn: 'Cyan', hex: '#1B7B88' },
  { id: 'lavender', labelZh: '薰衣草', labelEn: 'Lavender', hex: '#7A4DA8' }
]

// Fixed dark avatar swatches use white initials in both modes.
export const AVATAR_TEXT = '#FFFFFF'
export const AVATAR_PALETTE: string[] = [
  '#2E7D4F',
  '#2C63B8',
  '#A05714',
  '#7A4DA8',
  '#C64B3C',
  '#1B7B88',
  '#8C6A1D',
  '#4F6373'
]

export interface ThemePalette {
  isDark: boolean
  isAmoled: boolean
  background: string
  dialogMask: string
  strongDialogMask: string
  bannerCaption: string
  surface: string
  surfaceLow: string
  surfaceHigh: string
  surfaceCard: string
  onSurface: string
  onSurfaceMuted: string
  outline: string
  outlineSoft: string
  bannerStart: string
  bannerEnd: string
  primary: string
  onPrimary: string
  primaryContainer: string
  onPrimaryContainer: string
  secondary: string
  secondaryContainer: string
  onSecondaryContainer: string
  error: string
  onError: string
  errorContainer: string
  onErrorContainer: string
  gold: string
  silver: string
  bronze: string
  // Board colors
  boardFrame: string
  boardTray: string
  boardCell: string
  boardAltBox: string
  boardPeer: string
  boardSameDigit: string
  boardSelected: string
  boardHint: string
  boardErrorBg: string
  boardThickLine: string
  boardThinLine: string
  boardLockedText: string
  boardUserText: string
  boardErrorText: string
  boardNoteText: string
  boardCageLine: string
  keycapFace: string
  keycapActiveFace: string
}

interface Rgb {
  r: number
  g: number
  b: number
}

interface Hsl {
  h: number
  s: number
  l: number
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v))
}

export function parseHexColor(hex: string): Rgb {
  const clean = hex.trim().replace(/^#/, '')
  let r = 46
  let g = 125
  let b = 79
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    r = parseInt(clean.slice(0, 2), 16)
    g = parseInt(clean.slice(2, 4), 16)
    b = parseInt(clean.slice(4, 6), 16)
  } else if (/^[0-9a-fA-F]{8}$/.test(clean)) {
    r = parseInt(clean.slice(2, 4), 16)
    g = parseInt(clean.slice(4, 6), 16)
    b = parseInt(clean.slice(6, 8), 16)
  }
  return { r, g, b }
}

function rgbToHsl(rgb: Rgb): Hsl {
  const r = rgb.r / 255
  const g = rgb.g / 255
  const b = rgb.b / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  let h = 0
  let s = 0
  const l = (max + min) / 2
  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0)
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
    h /= 6
  }
  return { h: h * 360, s, l }
}

function hslToHex(h: number, s: number, l: number): string {
  const hh = ((h % 360) + 360) % 360 / 360
  const ss = clamp(s, 0, 1)
  const ll = clamp(l, 0, 1)

  const hue2rgb = (p: number, q: number, tIn: number): number => {
    let t = tIn
    if (t < 0) t += 1
    if (t > 1) t -= 1
    if (t < 1 / 6) return p + (q - p) * 6 * t
    if (t < 1 / 2) return q
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6
    return p
  }

  let r: number
  let g: number
  let b: number
  if (ss === 0) {
    r = ll
    g = ll
    b = ll
  } else {
    const q = ll < 0.5 ? ll * (1 + ss) : ll + ss - ll * ss
    const p = 2 * ll - q
    r = hue2rgb(p, q, hh + 1 / 3)
    g = hue2rgb(p, q, hh)
    b = hue2rgb(p, q, hh - 1 / 3)
  }
  const toHex = (x: number): string => Math.round(clamp(x, 0, 1) * 255).toString(16).padStart(2, '0')
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase()
}

export function hexWithAlpha(hex: string, alpha: number): string {
  const rgb = parseHexColor(hex)
  const a = Math.round(clamp(alpha, 0, 1) * 255).toString(16).padStart(2, '0')
  const r = rgb.r.toString(16).padStart(2, '0')
  const g = rgb.g.toString(16).padStart(2, '0')
  const b = rgb.b.toString(16).padStart(2, '0')
  return `#${a}${r}${g}${b}`.toUpperCase()
}

// Keep white action labels legible for user-defined hues, including yellow
// and cyan. Saturation alone doesn't predict perceived lightness.
function lightness(hex: string): number {
  const rgb = parseHexColor(hex)
  const linear = (v: number): number => {
    const c = v / 255
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  }
  return linear(rgb.r) * 0.2126 + linear(rgb.g) * 0.7152 + linear(rgb.b) * 0.0722
}

function accent(h: number, s: number, dark: boolean): string {
  let l = dark ? 0.70 : 0.42
  for (let i = 0; i < 16; i++) {
    const color = hslToHex(h, s, l)
    if (dark ? lightness(color) >= 0.41 : lightness(color) <= 0.168) return color
    l += dark ? 0.02 : -0.02
  }
  return hslToHex(h, s, l)
}

export function resolveDarkMode(mode: DarkThemeMode, systemDark: boolean): boolean {
  if (mode === DarkThemeMode.Light) return false
  if (mode === DarkThemeMode.Dark) return true
  return systemDark
}

export function buildThemePalette(settings: AppSettings, systemDark: boolean): ThemePalette {
  const isDark = resolveDarkMode(settings.darkTheme, systemDark)
  const isAmoled = isDark && settings.amoledBlack
  const seed = rgbToHsl(parseHexColor(settings.seedColorHex))

  let satScale = 1.0
  let secondaryHueShift = 28
  if (settings.paletteStyle === PaletteStyle.Neutral) satScale = 0.35
  else if (settings.paletteStyle === PaletteStyle.Vibrant) satScale = 1.25
  else if (settings.paletteStyle === PaletteStyle.Expressive) {
    satScale = 1.15
    secondaryHueShift = 115
  } else if (settings.paletteStyle === PaletteStyle.Rainbow) {
    satScale = 1.1
    secondaryHueShift = 160
  } else if (settings.paletteStyle === PaletteStyle.FruitSalad) {
    satScale = 1.15
    secondaryHueShift = 60
  } else if (settings.paletteStyle === PaletteStyle.Monochrome) {
    satScale = 0.0
  }

  const h = seed.h
  const s = clamp(seed.s * satScale, 0, 0.85)
  const neutralS = settings.paletteStyle === PaletteStyle.Monochrome ? 0 : Math.min(0.12, s * 0.22)
  const secH = (h + secondaryHueShift) % 360
  const secS = clamp(s * 0.72, 0, 0.65)

  const mono = settings.paletteStyle === PaletteStyle.Monochrome
  const primary = accent(h, mono ? 0 : clamp(s * 1.32, 0.35, 0.85), isDark)
  const secondary = accent(secH, mono ? 0 : Math.max(0.32, secS), isDark)
  const bannerStart = hslToHex(h + 12, mono ? 0 : 0.60, isDark ? 0.16 : 0.205)
  const bannerEnd = hslToHex(h + 28, mono ? 0 : 0.57, isDark ? 0.24 : 0.28)
  const monetBoard = settings.monetSudokuBoard

  if (!isDark) {
    const primaryContainer = hslToHex(h, mono ? 0 : clamp(s * 0.65, 0.14, 0.6), 0.92)
    const secondaryContainer = hslToHex(secH, mono ? 0 : clamp(secS * 0.6, 0.12, 0.55), 0.90)
    return {
      isDark: false,
      isAmoled: false,
      background: '#F3F4F6',
      dialogMask: '#66000000',
      strongDialogMask: '#99000000',
      bannerCaption: '#F2FFFFFF',
      surface: '#FFFFFF',
      surfaceLow: hslToHex(h, neutralS, 0.955),
      surfaceHigh: hslToHex(h, neutralS, 0.915),
      surfaceCard: '#FFFFFF',
      onSurface: '#191C21',
      onSurfaceMuted: '#60666D',
      outline: hslToHex(h, neutralS, 0.76),
      outlineSoft: hslToHex(h, neutralS, 0.91),
      bannerStart,
      bannerEnd,
      primary,
      onPrimary: '#FFFFFF',
      primaryContainer,
      onPrimaryContainer: hslToHex(h, Math.max(0.30, s), 0.16),
      secondary,
      secondaryContainer,
      onSecondaryContainer: hslToHex(secH, Math.max(0.26, secS), 0.18),
      error: '#BA2D2A',
      onError: '#FFFFFF',
      errorContainer: '#FDE8E6',
      onErrorContainer: '#691210',
      gold: '#B98833',
      silver: '#8595A7',
      bronze: '#C6997F',
      boardFrame: monetBoard ? hslToHex(h, neutralS, 0.985) : '#FFFFFF',
      boardTray: monetBoard ? hslToHex(h, neutralS, 0.935) : '#F0F1EE',
      boardCell: '#FFFFFF',
      boardAltBox: monetBoard ? hslToHex(h, clamp(s * 0.25, 0.04, 0.18), 0.978) : '#F5F6F4',
      boardPeer: monetBoard ? hslToHex(h, clamp(s * 0.48, 0.10, 0.36), 0.92) : '#ECEEEB',
      boardSameDigit: monetBoard ? hslToHex(h, clamp(s * 0.65, 0.16, 0.52), 0.84) : '#DFE3DF',
      boardSelected: monetBoard ? hslToHex(h, clamp(s * 0.72, 0.18, 0.58), 0.76) : '#D2D8D3',
      boardHint: hslToHex(secH, 0.58, 0.86),
      boardErrorBg: '#FCDAD7',
      boardThickLine: monetBoard ? hslToHex(h, Math.min(0.18, s), 0.31) : '#252B27',
      boardThinLine: monetBoard ? hslToHex(h, neutralS, 0.81) : '#C9CFCB',
      boardLockedText: '#141916',
      boardUserText: monetBoard ? primary : '#2257A7',
      boardErrorText: '#BA2D2A',
      boardNoteText: '#4F5A53',
      boardCageLine: monetBoard ? hslToHex(h, Math.min(0.45, s), 0.42) : '#5F6962',
      keycapFace: '#FFFFFF',
      keycapActiveFace: primary
    }
  }

  // Dark / AMOLED theme
  const primaryContainer = hslToHex(h, mono ? 0 : clamp(s * 0.55, 0.14, 0.48), 0.24)
  const secondaryContainer = hslToHex(secH, mono ? 0 : clamp(secS * 0.5, 0.12, 0.42), 0.24)
  const bg = isAmoled ? '#000000' : '#101113'
  const surface = isAmoled ? '#070807' : hslToHex(h, neutralS, 0.12)
  const surfaceLow = isAmoled ? '#0E100E' : hslToHex(h, neutralS, 0.15)
  const surfaceHigh = isAmoled ? '#171A17' : hslToHex(h, neutralS, 0.195)

  return {
    isDark: true,
    isAmoled,
    background: bg,
    dialogMask: '#80000000',
    strongDialogMask: '#B3000000',
    bannerCaption: '#FFFFFF',
    surface,
    surfaceLow,
    surfaceHigh,
    surfaceCard: isAmoled ? '#0B0D0B' : hslToHex(h, neutralS, 0.14),
    onSurface: '#EEF2EE',
    onSurfaceMuted: '#A4B0A6',
    outline: hslToHex(h, neutralS, 0.34),
    outlineSoft: hslToHex(h, neutralS, 0.24),
    bannerStart,
    bannerEnd,
    primary,
    onPrimary: '#101418',
    primaryContainer,
    onPrimaryContainer: hslToHex(h, clamp(s * 0.85, 0.2, 0.72), 0.88),
    secondary,
    secondaryContainer,
    onSecondaryContainer: hslToHex(secH, clamp(secS * 0.8, 0.2, 0.65), 0.88),
    error: '#F48B84',
    onError: '#32110E',
    errorContainer: '#4E1A18',
    onErrorContainer: '#FFDAD6',
    gold: '#B98833',
    silver: '#8595A7',
    bronze: '#C6997F',
    boardFrame: isAmoled ? '#0C0E0C' : hslToHex(h, neutralS, 0.145),
    boardTray: isAmoled ? '#050605' : hslToHex(h, neutralS, 0.105),
    boardCell: isAmoled ? '#0A0C0A' : hslToHex(h, neutralS, 0.14),
    boardAltBox: isAmoled ? '#131613' : (monetBoard ? hslToHex(h, clamp(s * 0.22, 0.05, 0.18), 0.165) : '#1B1F1C'),
    boardPeer: monetBoard ? hslToHex(h, clamp(s * 0.38, 0.10, 0.32), 0.20) : '#212623',
    boardSameDigit: monetBoard ? hslToHex(h, clamp(s * 0.52, 0.14, 0.45), 0.27) : '#2D3430',
    boardSelected: monetBoard ? hslToHex(h, clamp(s * 0.62, 0.18, 0.52), 0.31) : '#37403B',
    boardHint: hslToHex(secH, 0.45, 0.28),
    boardErrorBg: '#4A1B1A',
    boardThickLine: monetBoard ? hslToHex(h, Math.min(0.4, s), 0.62) : '#8B968E',
    boardThinLine: hslToHex(h, neutralS, 0.26),
    boardLockedText: '#F1F5F2',
    boardUserText: monetBoard ? primary : '#82B4FF',
    boardErrorText: '#FF948D',
    boardNoteText: '#9AA79D',
    boardCageLine: monetBoard ? hslToHex(h, Math.min(0.45, s), 0.58) : '#8D9890',
    keycapFace: isAmoled ? '#141714' : hslToHex(h, neutralS, 0.19),
    keycapActiveFace: primary
  }
}
