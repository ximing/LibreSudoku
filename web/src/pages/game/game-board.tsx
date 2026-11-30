import { observer } from '@rabjs/react'
import { Eye, EyeOff, Home, Pause, Play, RotateCcw, Trophy } from 'lucide-react'
import { isTerminal, type PlayState } from '../../engine/game.ts'
import { Board } from '../../components/board/index.tsx'
import { useApp } from '../../ui/context.tsx'
import { useI18n } from '../../i18n/use-i18n.ts'
import { formatDuration } from '../../ui/format.ts'

export const GameBoard = observer(function GameBoard({ game }: { game: PlayState }) {
  const { store, snapshot } = useApp()
  const i18n = useI18n()
  const ended = isTerminal(game.status)

  return (
    <div className="game-board-column">
      <div className="board-stage">
        <Board game={game} highlightSame={snapshot.preferences.highlightSame} mistakeHighlight={snapshot.preferences.mistakeHighlight} onSelect={(index) => store.select(index)} />
        {game.status === 'paused' ? (
          <div className="pause-cover" role="dialog" aria-modal="true" aria-labelledby="pause-title">
            <div className="pause-card">
              <span className="pause-icon"><Pause size={30} fill="currentColor" aria-hidden="true" /></span>
              <h2 id="pause-title">{i18n.t('game.pausedTitle')}</h2>
              <p>{i18n.t('game.pausedCopy')}</p>
              <button type="button" className="button accent large" autoFocus onClick={() => store.togglePaused()}><Play size={18} fill="currentColor" aria-hidden="true" />{i18n.t('game.resumePuzzle')}</button>
            </div>
          </div>
        ) : null}
      </div>
      {ended ? (
        <div className={game.status === 'won' ? 'end-banner won' : 'end-banner'}>
          <span className="end-icon">{game.status === 'won' ? <Trophy size={25} aria-hidden="true" /> : <RotateCcw size={24} aria-hidden="true" />}</span>
          <div>
            <strong>{game.status === 'won' ? i18n.t('game.wonTitle') : i18n.status(game.status)}</strong>
            <p>{game.status === 'won' ? i18n.t('game.wonCopy', { time: formatDuration(game.elapsedMs), mistakes: game.mistakes, hints: game.hintsUsed }) : game.status === 'gaveUp' ? i18n.t('game.gaveUpCopy') : i18n.t('game.limitCopy')}</p>
          </div>
          <div className="end-actions">
            <button type="button" className="button small" onClick={() => store.reveal(!game.revealSolution)}>{game.revealSolution ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}{game.revealSolution ? i18n.t('game.hideSolution') : i18n.t('game.showSolution')}</button>
            {game.status !== 'won' ? <button type="button" className="button small" onClick={() => store.requestRestart()}><RotateCcw size={15} aria-hidden="true" />{i18n.t('game.restart')}</button> : null}
            <button type="button" className="button primary small" onClick={() => store.setView('lobby')}><Home size={15} aria-hidden="true" />{i18n.t('common.done')}</button>
          </div>
        </div>
      ) : null}
    </div>
  )
})
