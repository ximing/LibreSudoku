import { observer } from '@rabjs/react'
import { useRef, useState } from 'react'
import { useApp } from '../../ui/context.tsx'
import { useI18n } from '../../i18n/use-i18n.ts'
import type { TranslationKey } from '../../i18n/en.ts'
import { BrandMark } from '../brand-mark/index.tsx'
import './styles.css'

export const AppDialog = observer(function AppDialog() {
  const { store, snapshot } = useApp()
  const i18n = useI18n()
  const t = i18n.t
  const [importText, setImportText] = useState('')
  const [importError, setImportError] = useState<string | null>(null)
  const importRequest = useRef(0)

  if (!snapshot.dialog) return null
  const dialog = snapshot.dialog
  const importing = dialog.kind === 'import'
  const titleKey: TranslationKey = importing ? 'dialog.importTitle' : `dialog.${dialog.kind}Title` as TranslationKey
  const copyKey: TranslationKey | null = importing ? 'dialog.importDescription' : `dialog.${dialog.kind}Copy` as TranslationKey

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-labelledby="dialog-title" onKeyDown={(event) => {
      if (event.key === 'Escape') store.dismissDialog()
    }}>
      <div className="modal-card">
        <div className="modal-puzzle-icon"><BrandMark /></div>
        <h2 id="dialog-title">{t(titleKey)}</h2>
        {copyKey ? <p>{t(copyKey)}</p> : null}
        {importing ? (
          <>
            <textarea autoFocus value={importText} onChange={(event) => setImportText(event.target.value)} rows={6} aria-label={t('dialog.puzzleText')} />
            {importError ? <p className="state" role="alert">{importError}</p> : null}
          </>
        ) : null}
        <div className="button-row modal-actions">
          <button type="button" className="button" autoFocus={!importing} onClick={() => {
            importRequest.current += 1
            setImportError(null)
            store.dismissDialog()
          }}>{t('common.cancel')}</button>
          <button
            type="button"
            className={`button ${dialog.kind === 'giveUp' || dialog.kind === 'delete' ? 'danger' : 'primary'}`}
            onClick={() => {
              if (!importing) {
                store.confirmDialog()
                return
              }
              const request = ++importRequest.current
              void store.importPuzzle(importText).then((error) => {
                if (request !== importRequest.current) return
                if (error) setImportError(error)
                else { setImportText(''); setImportError(null) }
              })
            }}
          >{importing ? t('dialog.import') : t('common.confirm')}</button>
        </div>
      </div>
    </div>
  )
})
