import { observer } from '@rabjs/react'
import { Copy, Eraser, Lightbulb, Pencil, Redo2, Undo2 } from 'lucide-react'
import { isTerminal, remainingCounts, type PlayState } from '../../engine/game.ts'
import { digitLabel, geometryOf } from '../../engine/types.ts'
import { useApp } from '../../ui/context.tsx'
import { useI18n } from '../../i18n/use-i18n.ts'

export const GameControls = observer(function GameControls({ game }: { game: PlayState }) {
  const { store, snapshot } = useApp()
  const i18n = useI18n()
  const t = i18n.t
  const geometry = geometryOf(game.type)
  const counts = remainingCounts(game)
  const ended = isTerminal(game.status)
  const digitFirst = snapshot.preferences.inputMethod === 'digit'
  const selectedValue = game.selected === null ? 0 : game.values[game.selected] ?? 0

  return (
    <aside className="game-controls-panel">
      <div className="input-mode-heading">
        <span>{digitFirst ? t('game.digitFirst') : t('game.cellFirst')}</span>
        <button type="button" aria-pressed={digitFirst} onClick={() => store.updatePreferences({ inputMethod: digitFirst ? 'cell' : 'digit' })}>
          <span>{digitFirst ? '1 → □' : '□ → 1'}</span>{digitFirst ? t('game.cellFirst') : t('game.digitFirst')}
        </button>
      </div>
      <div className="keycaps" data-size={geometry.size}>
        {counts.map((count, index) => {
          const digit = index + 1
          const clearing = !digitFirst && selectedValue === digit
          const disabled = ended || game.status === 'paused' || (count <= 0 && !clearing && !game.notesMode)
          return (
            <button key={digit} type="button" className="keycap" aria-pressed={digitFirst ? snapshot.armedDigit === digit : undefined} aria-label={t(digitFirst ? 'game.chooseDigit' : 'game.enterDigit', { digit: digitLabel(digit) })} disabled={disabled} onClick={() => store.inputDigit(digit)}>
              <span>{digitLabel(digit)}</span>{snapshot.preferences.showRemaining ? <small>{Math.max(0, count)}</small> : null}
            </button>
          )
        })}
      </div>
      <div className="game-tools">
        <button type="button" aria-pressed={game.notesMode} onClick={() => store.toggleNoteMode()} disabled={ended || game.status === 'paused'}><Pencil size={19} aria-hidden="true" /><span>{t('game.notes')}</span><kbd>N</kbd></button>
        <button type="button" aria-pressed={snapshot.eraseArmed} onClick={() => store.eraseCell()} disabled={ended || game.status === 'paused'}><Eraser size={19} aria-hidden="true" /><span>{t('game.erase')}</span><kbd>⌫</kbd></button>
        <button type="button" onClick={() => store.undoMove()} disabled={ended || game.status === 'paused' || game.undo.length === 0}><Undo2 size={19} aria-hidden="true" /><span>{t('game.undo')}</span></button>
        <button type="button" onClick={() => store.redoMove()} disabled={ended || game.status === 'paused' || game.redo.length === 0}><Redo2 size={19} aria-hidden="true" /><span>{t('game.redo')}</span></button>
        <button type="button" className="hint-button" onClick={() => store.useHint()} disabled={ended || game.status === 'paused' || game.selected === null}><Lightbulb size={19} aria-hidden="true" /><span>{t('game.hint')}</span><small>+30s</small></button>
      </div>
      <p className="input-help">{digitFirst ? t('game.digitFirstHelp') : t('game.cellFirstHelp')} {geometry.size === 12 ? t('game.twelveHelp') : ''} {t('game.hintHelp')}</p>
      <details className="shortcuts"><summary>{t('game.shortcuts')}</summary><p>{t('game.shortcutsCopy')}</p></details>
      <div className="copy-actions">
        <button type="button" className="button ghost" onClick={() => { const text = store.exportActive(false); if (text) void copyText(text, t('game.copyPrompt')) }}><Copy size={15} aria-hidden="true" />{t('game.copyPuzzle')}</button>
        <button type="button" className="button ghost" onClick={() => { const text = store.exportActive(true); if (text) void copyText(text, t('game.copyPrompt')) }}><Copy size={15} aria-hidden="true" />{t('game.copySolution')}</button>
      </div>
    </aside>
  )
})

async function copyText(text: string, prompt: string): Promise<void> {
  try { await navigator.clipboard.writeText(text) } catch { window.prompt(prompt, text) }
}
