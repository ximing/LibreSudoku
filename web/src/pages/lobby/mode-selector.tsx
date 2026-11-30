import { observer } from '@rabjs/react'
import { FileUp, Play } from 'lucide-react'
import { DIFFICULTIES, GAME_TYPES, GEOMETRIES } from '../../engine/types.ts'
import { useApp } from '../../ui/context.tsx'
import { useI18n } from '../../i18n/use-i18n.ts'
import type { TranslationKey } from '../../i18n/en.ts'

export const ModeSelector = observer(function ModeSelector() {
  const { store, snapshot } = useApp()
  const i18n = useI18n()
  const t = i18n.t

  return (
    <section className="mode-selector" id="new-game">
      <div className="section-heading">
        <div><h2>{t('lobby.setupTitle')}</h2><p>{t('lobby.setupSubtitle')}</p></div>
        <span className="local-badge"><span className="status-dot" />{t('lobby.local')}</span>
      </div>
      <fieldset className="grid-choice">
        <legend>{t('lobby.gridSize')}</legend>
        <div>
          {GAME_TYPES.map((type) => (
            <button key={type} type="button" aria-pressed={snapshot.preferences.lastType === type} onClick={() => store.setDraft(type, snapshot.preferences.lastDifficulty)}>
              <strong>{GEOMETRIES[type].label}</strong>
              <span>{Array.from({ length: type === 'Default6x6' ? 6 : type === 'Default9x9' ? 9 : 12 }, (_, index) => <i key={index} />)}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="difficulty-choice">
        <legend>{t('lobby.difficulty')}</legend>
        <div>
          {DIFFICULTIES.map((difficulty, index) => {
            const key = difficulty.toLowerCase() as 'easy' | 'moderate' | 'hard' | 'challenge'
            return (
              <button key={difficulty} type="button" aria-pressed={snapshot.preferences.lastDifficulty === difficulty} onClick={() => store.setDraft(snapshot.preferences.lastType, difficulty)}>
                <span className="difficulty-pips" aria-hidden="true">{Array.from({ length: 4 }, (_, pip) => <i key={pip} className={pip <= index ? 'active' : ''} />)}</span>
                <strong>{i18n.difficulty(difficulty)}</strong>
                <small>{t(`difficulty.${key}Hint` as TranslationKey)}</small>
              </button>
            )
          })}
        </div>
      </fieldset>
      {snapshot.generation.running ? <p className="state" role="status">{t('lobby.preparing')} <button type="button" className="button small" onClick={() => store.cancelGeneration()}>{t('common.cancel')}</button></p> : null}
      {snapshot.generation.error ? <p className="state" role="alert">{snapshot.generation.error}</p> : null}
      <div className="button-row mode-actions">
        <button type="button" className="button primary large" onClick={() => store.requestNewGame()} disabled={snapshot.generation.running}>
          <Play size={19} fill="currentColor" aria-hidden="true" />{t('lobby.start')}
        </button>
        <button type="button" className="button" onClick={() => store.openImport()}><FileUp size={18} aria-hidden="true" />{t('lobby.import')}</button>
      </div>
    </section>
  )
})
