import { observer } from '@rabjs/react'
import { Flame, Trophy, Zap } from 'lucide-react'
import { useApp } from '../../ui/context.tsx'
import { useI18n } from '../../i18n/use-i18n.ts'

export const PlayerProgress = observer(function PlayerProgress() {
  const { store, snapshot } = useApp()
  const i18n = useI18n()
  const stats = store.stats()
  const xp = snapshot.records.length * 120 + snapshot.dailyCompleted.length * 80
  const level = Math.floor(xp / 360) + 1
  const levelProgress = xp % 360

  return (
    <section className="player-progress">
      <div className="progress-level-icon"><Trophy size={24} aria-hidden="true" /></div>
      <div className="progress-level-copy">
        <div><strong>{i18n.t('lobby.level', { level })}</strong><span>{i18n.t('lobby.completed', { count: stats.gamesCompleted })}</span></div>
        <div className="xp-track" role="progressbar" aria-valuemin={0} aria-valuemax={360} aria-valuenow={levelProgress}>
          <span style={{ width: `${(levelProgress / 360) * 100}%` }} />
        </div>
        <small><Zap size={12} aria-hidden="true" />{i18n.t('lobby.nextLevel', { count: 360 - levelProgress, level: level + 1 })}</small>
      </div>
      <div className="progress-streak"><Flame size={20} aria-hidden="true" /><strong>{stats.dailyStreak}</strong><span>{i18n.t('nav.daily')}</span></div>
    </section>
  )
})
