import { observer } from '@rabjs/react'
import { Flag, Heart, Infinity as InfinityIcon, Pause, Play, RotateCcw, Settings2, TimerReset } from 'lucide-react'
import type { PlayState } from '../../engine/game.ts'
import { geometryOf, MISTAKE_LIMIT } from '../../engine/types.ts'
import { useApp } from '../../ui/context.tsx'
import { useI18n } from '../../i18n/use-i18n.ts'
import { formatDuration } from '../../ui/format.ts'

export const GameStatus = observer(function GameStatus({ game }: { game: PlayState }) {
  const { store, snapshot } = useApp()
  const i18n = useI18n()
  const geometry = geometryOf(game.type)
  const ended = game.status === 'won' || game.status === 'gaveUp' || game.status === 'mistakeLimit'
  const lives = snapshot.preferences.mistakesLimited ? Math.max(0, MISTAKE_LIMIT - game.mistakes) : null
  const filled = game.values.filter(Boolean).length
  const progress = Math.round((filled / game.values.length) * 100)

  return (
    <aside className="game-status-panel">
      <div className="game-mode-label">{game.dailyDate ? i18n.t('game.daily', { date: game.dailyDate }) : i18n.t('game.classic')}</div>
      <h1>{geometry.label}<span>{i18n.difficulty(game.difficulty)}</span></h1>
      <div className="timer-card">
        <div><TimerReset size={19} aria-hidden="true" /><span>{i18n.t('game.timer')}</span></div>
        <strong>{snapshot.preferences.showTimer ? formatDuration(game.elapsedMs) : '––:––'}</strong>
        <button type="button" aria-label={game.status === 'paused' ? i18n.t('game.resume') : i18n.t('game.pause')} disabled={ended} onClick={() => store.togglePaused()}>
          {game.status === 'paused' ? <Play size={19} fill="currentColor" aria-hidden="true" /> : <Pause size={19} fill="currentColor" aria-hidden="true" />}
        </button>
      </div>
      <div className="lives-block">
        <div><span>{i18n.t('game.mistakes')}</span><strong>{lives === null ? game.mistakes : i18n.t('game.lives', { count: lives })}</strong></div>
        {lives === null ? (
          <span className="unlimited-lives"><InfinityIcon size={25} aria-hidden="true" />{i18n.t('game.unlimited')}</span>
        ) : (
          <div className="heart-row" aria-label={i18n.t('game.lives', { count: lives })}>
            {Array.from({ length: MISTAKE_LIMIT }, (_, index) => <Heart key={index} size={25} fill={index < lives ? 'currentColor' : 'none'} className={index < lives ? 'heart-full' : 'heart-empty'} aria-hidden="true" />)}
          </div>
        )}
      </div>
      <div className="grid-progress-block">
        <div><span>{i18n.t('game.progress')}</span><strong>{progress}%</strong></div>
        <div className="grid-progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}><span style={{ width: `${progress}%` }} /></div>
      </div>
      <dl className="run-stats">
        <div><dt>{i18n.t('game.hints')}</dt><dd>{game.hintsUsed}</dd></div>
        <div><dt>{i18n.t('game.notesTaken')}</dt><dd>{game.notesTaken}</dd></div>
      </dl>
      <div className="run-actions">
        <button type="button" className="button" onClick={() => store.requestRestart()} disabled={game.status === 'won'}><RotateCcw size={16} aria-hidden="true" />{i18n.t('game.restart')}</button>
        <button type="button" className="button ghost give-up-button" onClick={() => store.requestGiveUp()} disabled={ended}><Flag size={16} aria-hidden="true" />{i18n.t('game.giveUp')}</button>
      </div>
      <details className="run-settings">
        <summary><Settings2 size={16} aria-hidden="true" />{i18n.t('game.mistakeMarks')}</summary>
        <label className="check"><input type="checkbox" checked={snapshot.preferences.mistakesLimited} onChange={(event) => store.updatePreferences({ mistakesLimited: event.target.checked })} />{i18n.t('game.limitMistakes')}</label>
        <label className="check"><input type="checkbox" checked={snapshot.preferences.resetTimer} onChange={(event) => store.updatePreferences({ resetTimer: event.target.checked })} />{i18n.t('game.resetTimer')}</label>
        <select aria-label={i18n.t('game.mistakeMarks')} value={snapshot.preferences.mistakeHighlight} onChange={(event) => {
          const mistakeHighlight = event.target.value
          if (mistakeHighlight === 'off' || mistakeHighlight === 'conflict' || mistakeHighlight === 'solution') store.updatePreferences({ mistakeHighlight })
        }}>
          <option value="conflict">{i18n.t('game.markConflicts')}</option>
          <option value="solution">{i18n.t('game.markSolution')}</option>
          <option value="off">{i18n.t('game.markOff')}</option>
        </select>
      </details>
    </aside>
  )
})
