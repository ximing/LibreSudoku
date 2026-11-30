import { observer } from '@rabjs/react'
import { ArrowDown, Play, Sparkles } from 'lucide-react'
import { GEOMETRIES } from '../../engine/types.ts'
import { useApp } from '../../ui/context.tsx'
import { useI18n } from '../../i18n/use-i18n.ts'
import { formatDuration } from '../../ui/format.ts'
import { GameList } from '../../components/game-list/index.tsx'
import { DailyQuest } from './daily-quest.tsx'
import { ModeSelector } from './mode-selector.tsx'
import { PlayerProgress } from './player-progress.tsx'
import { PuzzlePreview } from './puzzle-preview.tsx'
import './styles.css'

export const Lobby = observer(function Lobby() {
  const { store, snapshot } = useApp()
  const i18n = useI18n()
  const resume = store.resumableGame()
  const unfinished = snapshot.games.filter((game) => game.status === 'playing' || game.status === 'paused')
  const retryable = snapshot.games.filter((game) => game.status === 'gaveUp' || game.status === 'mistakeLimit')

  return (
    <div className="lobby-page">
      <section className="lobby-hero">
        <div className="hero-copy">
          <p className="hero-eyebrow"><Sparkles size={15} aria-hidden="true" />{i18n.t('lobby.eyebrow')}</p>
          <h1>{i18n.t(resume ? 'lobby.titleResume' : 'lobby.title')}</h1>
          <p className="hero-subtitle">{i18n.t('lobby.subtitle')}</p>
          {resume ? <p className="resume-meta">{i18n.t('lobby.continueMeta', { grid: GEOMETRIES[resume.type].label, difficulty: i18n.difficulty(resume.difficulty), time: formatDuration(resume.elapsedMs) })}</p> : null}
          <div className="button-row hero-actions">
            {resume ? (
              <button type="button" className="button accent large" onClick={() => store.continueGame(resume.id)}>
                <Play size={19} fill="currentColor" aria-hidden="true" />{i18n.t('lobby.continue')}
              </button>
            ) : (
              <button type="button" className="button accent large" disabled={snapshot.generation.running} onClick={() => store.requestNewGame()}>
                <Play size={19} fill="currentColor" aria-hidden="true" />{i18n.t('lobby.start')}
              </button>
            )}
            <button type="button" className="button hero-secondary" onClick={() => document.getElementById('new-game')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}>
              {i18n.t('lobby.newAdventure')}<ArrowDown size={17} aria-hidden="true" />
            </button>
          </div>
        </div>
        <div className="hero-visual"><PuzzlePreview game={resume} /><p>{i18n.t('lobby.preview')}</p></div>
      </section>
      <div className="lobby-grid">
        <div className="lobby-main-column">
          <ModeSelector />
          <GameList title={i18n.t('lobby.activeGames')} games={unfinished} onOpen={(id) => store.continueGame(id)} onDelete={(id) => store.requestDelete(id)} />
          <GameList title={i18n.t('lobby.retryGames')} games={retryable} retry onOpen={(id) => store.continueGame(id)} onDelete={(id) => store.requestDelete(id)} />
        </div>
        <aside className="lobby-side-column"><DailyQuest /><PlayerProgress /></aside>
      </div>
    </div>
  )
})
