import { observer, useService } from '@rabjs/react'
import { Cloud, LogIn, LogOut, Save, Sparkles, UserPlus, UserRound } from 'lucide-react'
import { useApp } from '../../ui/context.tsx'
import { useI18n } from '../../i18n/use-i18n.ts'
import { AccountService } from './account.service.ts'

export const AuthPanel = observer(function AuthPanel() {
  const { store, snapshot } = useApp()
  const account = useService(AccountService)
  const i18n = useI18n()
  const t = i18n.t
  const user = snapshot.session?.user ?? null

  return (
    <section className="account-panel auth-panel">
      <div className="auth-heading"><span className="auth-avatar"><UserRound size={27} aria-hidden="true" /></span><div><h2>{user ? user.displayName : t('account.signIn')}</h2><p>{user ? `${user.username ?? t('common.guest')} · ${user.isGuest ? t('common.guest') : t('common.member')}` : t('account.subtitle')}</p></div></div>
      {user ? (
        <>
          <form onSubmit={(event) => { event.preventDefault(); void account.saveProfile() }}>
            <label>{t('account.displayName')}<input value={account.displayName} onChange={(event) => account.setDisplayName(event.target.value)} maxLength={64} /></label>
            <label>{t('account.avatarSeed')}<input value={account.avatarSeed} onChange={(event) => account.setAvatarSeed(event.target.value)} inputMode="numeric" /></label>
            <button type="submit" className="button primary"><Save size={15} aria-hidden="true" />{t('account.saveProfile')}</button>
          </form>
          {user.isGuest ? <form className="nested-form" onSubmit={(event) => { event.preventDefault(); void account.bind() }}><h3><UserPlus size={17} aria-hidden="true" />{t('account.addPassword')}</h3><CredentialFields /><button type="submit" className="button">{t('account.bindGuest')}</button></form> : null}
          <button type="button" className="button ghost logout-button" onClick={() => void store.logout()}><LogOut size={16} aria-hidden="true" />{t('account.logout')}</button>
        </>
      ) : (
        <>
          <form onSubmit={(event) => { event.preventDefault(); void account.guest() }}>
            <label>{t('account.guestName')}<input value={account.displayName} onChange={(event) => account.setDisplayName(event.target.value)} maxLength={64} /></label>
            <button type="submit" className="button primary"><Sparkles size={16} aria-hidden="true" />{t('account.guestCta')}</button>
          </form>
          <form className="nested-form" onSubmit={(event) => { event.preventDefault(); void account.login() }}><h3><LogIn size={17} aria-hidden="true" />{t('account.passwordTitle')}</h3><CredentialFields /><div className="button-row"><button type="submit" className="button">{t('account.login')}</button><button type="button" className="button" onClick={() => void account.register()}>{t('account.register')}</button></div></form>
        </>
      )}
      {account.authMessage ? <div className="state" role="status">{account.authMessage === 'avatar-invalid' ? t('account.avatarInvalid') : account.authMessage}</div> : null}
      <div className="aimo-login"><h3><Cloud size={17} aria-hidden="true" />{t('account.aimo')}</h3><p>{t('account.aimoDescription')}</p><button type="button" className="button" disabled={!snapshot.oidcEnabled || account.oidcBusy || user?.oidcLinked === true} onClick={() => void account.oidc()}>{t(user?.oidcLinked ? 'account.aimoLinked' : user ? 'account.aimoBind' : 'account.aimoCta')}</button><p className="quiet">{snapshot.oidcEnabled === null ? t('account.oidcChecking') : snapshot.oidcEnabled ? t('account.oidcConfigured') : t('account.oidcMissing')}</p></div>
    </section>
  )
})

const CredentialFields = observer(function CredentialFields() {
  const account = useService(AccountService)
  const i18n = useI18n()
  return <><label>{i18n.t('account.username')}<input value={account.username} onChange={(event) => account.setUsername(event.target.value)} autoComplete="username" /></label><label>{i18n.t('account.password')}<input value={account.password} onChange={(event) => account.setPassword(event.target.value)} type="password" autoComplete="current-password" /></label></>
})
