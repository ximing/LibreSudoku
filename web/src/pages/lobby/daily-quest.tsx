import { observer } from '@rabjs/react'
import { CalendarCheck, Flame, Play, Sparkles } from 'lucide-react'
import { difficultyForDate, dailyStreak, localIsoDate } from '../../engine/daily.ts'
import { useApp } from '../../ui/context.tsx'
import { useI18n } from '../../i18n/use-i18n.ts'

export const DailyQuest = observer(function DailyQuest() {
  const { store, snapshot } = useApp()
  const i18n = useI18n()
  const today = localIsoDate()
  const game = snapshot.games.find((item) => item.dailyDate === today)
  const completed = snapshot.dailyCompleted.includes(today)
  const streak = dailyStreak(snapshot.dailyCompleted, today)
  const difficulty = difficultyForDate(today) ?? 'Moderate'
  const retry = game?.status === 'gaveUp' || game?.status === 'mistakeLimit'

  return (
    <section className="daily-quest">
      <div className="quest-ribbon"><Sparkles size={16} aria-hidden="true" />{i18n.t('lobby.dailyLabel')}</div>
      <div className="quest-calendar" aria-hidden="true">
        <span>{new Intl.DateTimeFormat(i18n.locale === 'zh' ? 'zh-CN' : 'en', { weekday: 'short' }).format(new Date())}</span>
        <strong>{new Date().getDate()}</strong>
        <CalendarCheck size={23} />
      </div>
      <h2>{i18n.t('lobby.dailyTitle')}</h2>
      <p className="quest-description">{i18n.t('lobby.dailyDescription')}</p>
      <div className="quest-meta">
        <span>{i18n.difficulty(difficulty)}</span><span>9×9</span><span><Flame size={15} aria-hidden="true" />{i18n.t('lobby.streak', { count: streak })}</span>
      </div>
      <p className="quest-state">
        {completed ? i18n.t('lobby.dailyCompleted') : retry ? i18n.t('lobby.dailyRetry') : game ? i18n.t('lobby.dailyInProgress') : ''}
      </p>
      <button type="button" className="button accent large quest-button" disabled={snapshot.generation.running} onClick={() => store.openDaily()}>
        <Play size={18} fill="currentColor" aria-hidden="true" />
        {completed ? i18n.t('lobby.viewDaily') : game ? i18n.t('lobby.openDaily') : i18n.t('lobby.playDaily')}
      </button>
    </section>
  )
})
