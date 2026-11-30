import { has, register, Service } from '@rabjs/react'
import { en, type TranslationKey } from './en.ts'
import { zh } from './zh.ts'

export type Locale = 'en' | 'zh'
export type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string

const STORAGE_KEY = 'libresudoku.locale'
const dictionaries = { en, zh }

export class I18nService extends Service {
  locale: Locale = initialLocale()

  setLocale(locale: Locale): void {
    this.locale = locale
    document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en'
    try {
      window.localStorage.setItem(STORAGE_KEY, locale)
    } catch {
      // Language switching still works when storage is unavailable.
    }
  }

  toggleLocale(): void {
    this.setLocale(this.locale === 'en' ? 'zh' : 'en')
  }

  t: Translate = (key, params) => {
    let text: string = dictionaries[this.locale][key]
    for (const [name, value] of Object.entries(params ?? {})) {
      text = text.replaceAll(`{${name}}`, String(value))
    }
    return text
  }

  difficulty(value: string): string {
    const key = `difficulty.${value.toLowerCase()}`
    return key in en ? this.t(key as TranslationKey) : value
  }

  status(value: string): string {
    const key = `status.${value}`
    return key in en ? this.t(key as TranslationKey) : value
  }
}

function initialLocale(): Locale {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY)
    if (saved === 'en' || saved === 'zh') return saved
    return window.navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en'
  } catch {
    return 'en'
  }
}

if (!has(I18nService)) register(I18nService)

export function translateStoreMessage(message: string, t: Translate): string {
  const messages: Record<string, TranslationKey> = {
    'The puzzle is ready.': 'message.puzzleReady',
    'Signed out.': 'message.signedOut',
    'Signed in.': 'message.signedIn',
    'Playing with a guest cloud account.': 'message.guestCloud',
    'Profile saved.': 'message.profileSaved',
    'This guest is now a full account.': 'message.guestBound',
    'Cloud save restored on this device.': 'message.cloudRestored',
    'This browser refused to store the game.': 'message.saveRefused',
    'The win is saved on this device. The score stays queued for this account.': 'message.scoreQueued',
    'Today’s daily challenge is already complete.': 'message.dailyComplete',
  }
  const key = messages[message]
  return key ? t(key) : message
}
