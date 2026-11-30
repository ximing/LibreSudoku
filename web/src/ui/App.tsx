import { bindServices, observer } from '@rabjs/react'
import { useEffect, useState } from 'react'
import { createStore, type AppStore as AppStoreType, AppStore } from '../app/store.ts'
import { AppDialog } from '../components/app-dialog/index.tsx'
import { AppHeader } from '../components/app-header/index.tsx'
import { translateStoreMessage } from '../i18n/index.ts'
import { useI18n } from '../i18n/use-i18n.ts'
import { AccountScreen } from '../pages/account/index.tsx'
import { DailyScreen } from '../pages/daily/index.tsx'
import { GameScreen } from '../pages/game/index.tsx'
import { HistoryScreen } from '../pages/history/index.tsx'
import { Lobby } from '../pages/lobby/index.tsx'
import { armSound } from './sound.ts'
import { useApp } from './context.tsx'

export function App({ store }: { store?: AppStoreType }) {
  const [instance] = useState(() => store ?? createStore(window.localStorage))
  const [BoundShell] = useState(() => bindServices(Shell, [[AppStore, () => instance, {}]]))
  return <BoundShell />
}

const Shell = observer(function Shell() {
  const { store, snapshot } = useApp()
  const i18n = useI18n()
  const t = i18n.t

  useEffect(() => { void store.completeOidc() }, [store])

  useEffect(() => {
    document.documentElement.dataset.theme = snapshot.preferences.theme
    document.documentElement.style.colorScheme = snapshot.preferences.theme === 'light' ? 'light' : 'dark'
  }, [snapshot.preferences.theme])

  useEffect(() => {
    document.documentElement.lang = i18n.locale === 'zh' ? 'zh-CN' : 'en'
  }, [i18n.locale])

  useEffect(() => {
    const arm = () => { if (snapshot.preferences.sound) armSound() }
    window.addEventListener('pointerdown', arm)
    return () => window.removeEventListener('pointerdown', arm)
  }, [snapshot.preferences.sound])

  return (
    <div className="app-shell">
      <AppHeader />
      {snapshot.notice ? (
        <p className="app-notice" role="status">
          {translateStoreMessage(snapshot.notice, t)}
          <button type="button" onClick={() => store.dismissNotice()}>{t('common.dismiss')}</button>
        </p>
      ) : null}
      {snapshot.saveWarning ? <p className="app-notice" role="alert">{translateStoreMessage(snapshot.saveWarning, t)}</p> : null}
      <main className={snapshot.view === 'game' ? 'app-content game-content' : 'app-content'}>
        {snapshot.view === 'lobby' ? <Lobby /> : null}
        {snapshot.view === 'game' ? <GameScreen /> : null}
        {snapshot.view === 'daily' ? <DailyScreen /> : null}
        {snapshot.view === 'history' ? <HistoryScreen /> : null}
        {snapshot.view === 'account' ? <AccountScreen /> : null}
      </main>
      <AppDialog />
    </div>
  )
})
