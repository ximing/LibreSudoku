import { observer } from '@rabjs/react'
import { CloudDownload, CloudUpload, RefreshCw } from 'lucide-react'
import { useApp } from '../../ui/context.tsx'
import { useI18n } from '../../i18n/use-i18n.ts'

export const CloudPanel = observer(function CloudPanel() {
  const { store, snapshot } = useApp()
  const i18n = useI18n()
  const t = i18n.t
  return (
    <section className="account-panel cloud-panel">
      <h2><RefreshCw size={19} aria-hidden="true" />{t('account.cloud')}</h2>
      <div className="cloud-status"><span className="cloud-icon"><CloudUpload size={26} aria-hidden="true" /></span><div><strong>{t('account.revision', { revision: snapshot.syncRevision })}</strong><p>{snapshot.dirty ? t('account.dirty') : t('account.clean')}</p></div><span className={snapshot.dirty ? 'sync-dot dirty' : 'sync-dot'} /></div>
      <button type="button" className="button primary" disabled={snapshot.syncing || !snapshot.session?.user} onClick={() => void store.syncNow()}><RefreshCw size={16} className={snapshot.syncing ? 'spinning' : ''} aria-hidden="true" />{snapshot.syncing ? t('account.syncing') : t('account.syncNow')}</button>
      {snapshot.syncError ? <div className="state" role="alert">{snapshot.syncError}</div> : null}
      {snapshot.conflict ? <div className="cloud-conflict"><p>{t('account.conflict', { revision: snapshot.conflict.revision })}</p><div className="button-row"><button type="button" className="button" onClick={() => void store.syncNow('push')}><CloudUpload size={15} aria-hidden="true" />{t('account.keepDevice')}</button><button type="button" className="button" onClick={() => void store.syncNow('pull')}><CloudDownload size={15} aria-hidden="true" />{t('account.useCloud')}</button></div></div> : null}
    </section>
  )
})
