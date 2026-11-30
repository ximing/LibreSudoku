import { observer } from '@rabjs/react'
import { CalendarCheck, Check, Flame, Play, Sparkles, Trophy } from 'lucide-react'
import { addDays, bestDailyStreak, dailyStreak, difficultyForDate, epochDay, localIsoDate } from '../../engine/daily.ts'
import { useApp } from '../../ui/context.tsx'
import { useI18n } from '../../i18n/use-i18n.ts'
import './styles.css'

export const DailyScreen = observer(function DailyScreen() {
  const { store, snapshot } = useApp()
  const i18n = useI18n()
  const t = i18n.t
  const today = localIsoDate()
  const game = snapshot.games.find((item) => item.dailyDate === today)
  const streak = dailyStreak(snapshot.dailyCompleted, today)
  const completed = snapshot.dailyCompleted.includes(today)
  const day = epochDay(today) ?? 0
  const mondayOffset = (((day + 4) % 7) + 6) % 7
  const week = Array.from({ length: 7 }, (_, index) => addDays(today, index - mondayOffset) ?? today)

  return (
    <div className="daily-page">
      <header className="page-heading"><p className="eyebrow">{t('nav.daily')}</p><h1>{t('daily.title')}</h1><p>{t('daily.subtitle')}</p></header>
      <div className="daily-layout">
        <section className="daily-main-card">
          <div className="daily-card-copy">
            <span className="daily-spark"><Sparkles size={18} aria-hidden="true" /></span>
            <p className="daily-date">{new Intl.DateTimeFormat(i18n.locale === 'zh' ? 'zh-CN' : 'en', { month: 'long', day: 'numeric', weekday: 'long' }).format(new Date(`${today}T12:00:00`))}</p>
            <h2>{t('daily.today')}</h2>
            <p>{t('daily.difficulty', { difficulty: i18n.difficulty(difficultyForDate(today) ?? 'Moderate') })}</p>
            {game ? <span className="daily-status"><span className="status-dot" />{t('daily.status', { status: i18n.status(game.status) })}</span> : null}
            {snapshot.generation.running ? <div className="state" role="status">{t('daily.preparing')}<button type="button" className="button small" onClick={() => store.cancelGeneration()}>{t('common.cancel')}</button></div> : null}
            {snapshot.generation.error ? <div className="state" role="alert">{snapshot.generation.error}</div> : null}
            <button type="button" className="button accent large daily-play-button" onClick={() => store.openDaily()} disabled={snapshot.generation.running}>
              <Play size={19} fill="currentColor" aria-hidden="true" />{snapshot.generation.running ? t('daily.preparing') : completed ? t('daily.openCompleted') : t('daily.open')}
            </button>
          </div>
          <div className={completed ? 'daily-medallion complete' : 'daily-medallion'} aria-hidden="true">
            <span>{new Date(`${today}T12:00:00`).getDate()}</span>
            {completed ? <Check size={35} /> : <CalendarCheck size={35} />}
          </div>
        </section>
        <aside className="daily-stats">
          <div className="daily-stat-feature"><Flame size={28} aria-hidden="true" /><span>{t('daily.currentStreak')}</span><strong>{streak}</strong><small>{t('daily.days', { count: streak })}</small></div>
          <div><Trophy size={20} aria-hidden="true" /><span>{t('daily.bestStreak')}</span><strong>{bestDailyStreak(snapshot.dailyCompleted)}</strong></div>
          <div><CalendarCheck size={20} aria-hidden="true" /><span>{t('daily.completedCount')}</span><strong>{snapshot.dailyCompleted.length}</strong></div>
        </aside>
      </div>
      <section className="quest-week">
        <h2>{t('daily.week')}</h2>
        <div className="week-grid">
          {week.map((date) => {
            const done = snapshot.dailyCompleted.includes(date)
            const isToday = date === today
            const future = (epochDay(date) ?? 0) > day
            return (
              <div key={date} className={`${done ? 'done' : ''} ${isToday ? 'today' : ''} ${future ? 'future' : ''}`}>
                <span>{new Intl.DateTimeFormat(i18n.locale === 'zh' ? 'zh-CN' : 'en', { weekday: 'short' }).format(new Date(`${date}T12:00:00`))}</span>
                <strong>{new Date(`${date}T12:00:00`).getDate()}</strong>
                <i>{done ? <Check size={17} aria-label={t('daily.completedOn', { date })} /> : null}</i>
              </div>
            )
          })}
        </div>
        {snapshot.dailyCompleted.length === 0 ? <p className="state state-empty">{t('daily.noHistory')}</p> : null}
      </section>
    </div>
  )
})
