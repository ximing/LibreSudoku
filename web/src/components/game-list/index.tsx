import { observer } from '@rabjs/react'
import { Play, RotateCcw, Trash2 } from 'lucide-react'
import type { PlayState } from '../../engine/game.ts'
import { GEOMETRIES } from '../../engine/types.ts'
import { useI18n } from '../../i18n/use-i18n.ts'
import { formatDuration } from '../../ui/format.ts'
import './styles.css'

export const GameList = observer(function GameList({ title, games, retry = false, onOpen, onDelete }: {
  title: string
  games: PlayState[]
  retry?: boolean
  onOpen: (id: string) => void
  onDelete: (id: string) => void
}) {
  const i18n = useI18n()
  if (games.length === 0) return null

  return (
    <section className="saved-games">
      <div className="saved-games-heading"><h2>{title}</h2><span>{games.length}</span></div>
      <ul>
        {games.map((game) => {
          const filled = game.values.filter(Boolean).length
          const progress = Math.round((filled / game.values.length) * 100)
          return (
            <li key={game.id}>
              <button type="button" className="saved-game-main" onClick={() => onOpen(game.id)}>
                <span className={retry ? 'saved-game-icon retry' : 'saved-game-icon'}>
                  {retry ? <RotateCcw size={19} aria-hidden="true" /> : <Play size={19} fill="currentColor" aria-hidden="true" />}
                </span>
                <span className="saved-game-copy">
                  <strong>{GEOMETRIES[game.type].label} · {i18n.difficulty(game.difficulty)}</strong>
                  <small>{formatDuration(game.elapsedMs)} · {i18n.t('history.mistakes', { count: game.mistakes })}</small>
                  <span className="saved-game-progress"><span style={{ width: `${progress}%` }} /></span>
                </span>
                <span className="saved-game-percent">{progress}%</span>
              </button>
              <button type="button" className="saved-game-delete" aria-label={`${i18n.t('dialog.deleteTitle')} ${GEOMETRIES[game.type].label}`} onClick={() => onDelete(game.id)}>
                <Trash2 size={17} aria-hidden="true" />
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
})
