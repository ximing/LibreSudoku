import { observer, useService } from '@rabjs/react'
import { PlugZap, Save, Server } from 'lucide-react'
import { useApp } from '../../ui/context.tsx'
import { useI18n } from '../../i18n/use-i18n.ts'
import { AccountService } from './account.service.ts'

export const ServerPanel = observer(function ServerPanel() {
  const { store, snapshot } = useApp()
  const account = useService(AccountService)
  const i18n = useI18n()
  const t = i18n.t
  return (
    <section className="account-panel server-panel">
      <h2><Server size={19} aria-hidden="true" />{t('account.server')}</h2>
      <p className="panel-description">{t('account.serverDescription')}</p>
      <form onSubmit={(event) => { event.preventDefault(); account.saveServer() }}>
        <label>{t('account.serverUrl')}<input value={account.server} onChange={(event) => account.setServer(event.target.value)} autoComplete="off" spellCheck={false} /></label>
        <div className="button-row"><button type="submit" className="button"><Save size={15} aria-hidden="true" />{t('account.saveServer')}</button><button type="button" className="button" onClick={() => void store.checkHealth()} disabled={snapshot.health.loading}><PlugZap size={15} aria-hidden="true" />{snapshot.health.loading ? t('account.checking') : t('account.checkHealth')}</button></div>
      </form>
      {account.serverMessage ? <div className="state" role="alert">{account.serverMessage}</div> : null}
      {snapshot.health.loading ? <div className="state" role="status">{t('account.checkingHealth')}</div> : null}
      {snapshot.health.status ? <div className="state success-state" role="status">{t('account.health', { status: snapshot.health.status })}</div> : null}
      {snapshot.health.error ? <div className="state" role="alert">{snapshot.health.error}</div> : null}
    </section>
  )
})
