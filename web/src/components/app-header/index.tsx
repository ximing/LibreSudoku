import { CalendarDays, Gamepad2, History, Languages, Moon, MoonStar, Sun, UserRound, Volume2, VolumeX } from 'lucide-react'
import { observer } from '@rabjs/react'
import { useApp } from '../../ui/context.tsx'
import { useI18n } from '../../i18n/use-i18n.ts'
import { armSound } from '../../ui/sound.ts'
import { BrandMark } from '../brand-mark/index.tsx'
import './styles.css'

export const AppHeader = observer(function AppHeader() {
  const { store, snapshot } = useApp()
  const i18n = useI18n()
  const t = i18n.t
  const theme = snapshot.preferences.theme
  const nextTheme = theme === 'light' ? 'dark' : theme === 'dark' ? 'amoled' : 'light'
  const nav = [
    { view: 'lobby' as const, label: t('nav.play'), icon: Gamepad2, active: snapshot.view === 'lobby' || snapshot.view === 'game' },
    { view: 'daily' as const, label: t('nav.daily'), icon: CalendarDays, active: snapshot.view === 'daily' },
    { view: 'history' as const, label: t('nav.history'), icon: History, active: snapshot.view === 'history' },
  ]

  return (
    <header className="app-header">
      <button type="button" className="app-brand" aria-label={t('nav.home')} onClick={() => store.setView('lobby')}>
        <BrandMark />
        <span><strong>{t('app.name')}</strong><small>{t('app.tagline')}</small></span>
      </button>
      <nav className="game-nav" aria-label={t('nav.primary')}>
        {nav.map(({ view, label, icon: Icon, active }) => (
          <button key={view} type="button" className="nav-item" aria-current={active ? 'page' : undefined} onClick={() => store.setView(view)}>
            <Icon size={18} aria-hidden="true" /><span>{label}</span>
          </button>
        ))}
      </nav>
      <div className="header-actions">
        <button type="button" className="language-switch" aria-label={t('nav.language')} onClick={() => i18n.toggleLocale()}>
          <Languages size={17} aria-hidden="true" /><span>{i18n.locale === 'en' ? '中文' : 'EN'}</span>
        </button>
        <button
          type="button"
          className="round-action"
          aria-label={t('nav.theme', { theme: t(`theme.${theme}`), next: t(`theme.${nextTheme}`) })}
          onClick={() => store.updatePreferences({ theme: nextTheme })}
        >
          {theme === 'light' ? <Sun size={18} aria-hidden="true" /> : theme === 'dark' ? <Moon size={18} aria-hidden="true" /> : <MoonStar size={18} aria-hidden="true" />}
        </button>
        <button
          type="button"
          className="round-action"
          aria-pressed={snapshot.preferences.sound}
          aria-label={snapshot.preferences.sound ? t('nav.soundOn') : t('nav.soundOff')}
          onClick={() => {
            const sound = !snapshot.preferences.sound
            if (sound) armSound()
            store.updatePreferences({ sound })
          }}
        >
          {snapshot.preferences.sound ? <Volume2 size={18} aria-hidden="true" /> : <VolumeX size={18} aria-hidden="true" />}
        </button>
        <button type="button" className="profile-action" aria-current={snapshot.view === 'account' ? 'page' : undefined} onClick={() => store.setView('account')}>
          <span className="profile-avatar"><UserRound size={18} aria-hidden="true" /></span>
          <span>{snapshot.session?.user.displayName || t('nav.profile')}</span>
        </button>
      </div>
    </header>
  )
})
