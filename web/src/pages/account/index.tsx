import { bindServices, observer, useService } from '@rabjs/react'
import { useEffect } from 'react'
import { useApp } from '../../ui/context.tsx'
import { useI18n } from '../../i18n/use-i18n.ts'
import { AccountService } from './account.service.ts'
import { AuthPanel } from './auth-panel.tsx'
import { CloudPanel } from './cloud-panel.tsx'
import { LeaderboardPanel } from './leaderboard-panel.tsx'
import { ServerPanel } from './server-panel.tsx'
import './styles.css'

const AccountContent = observer(function AccountContent() {
  const { snapshot } = useApp()
  const account = useService(AccountService)
  const i18n = useI18n()
  const user = snapshot.session?.user

  useEffect(() => { account.initialize() }, [account])
  useEffect(() => { account.syncProfile() }, [account, user?.id, user?.displayName, user?.avatarSeed])

  return (
    <div className="account-page">
      <header className="page-heading"><p className="eyebrow">{i18n.t('nav.profile')}</p><h1>{i18n.t('account.title')}</h1><p>{i18n.t('account.subtitle')}</p></header>
      <div className="account-grid"><AuthPanel /><div className="account-side"><ServerPanel /><CloudPanel /><LeaderboardPanel /></div></div>
    </div>
  )
})

export const AccountScreen = bindServices(AccountContent, [AccountService])
