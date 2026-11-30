import { observer } from '@rabjs/react'
import { Award, CalendarDays, CheckCircle2, Flame, Lightbulb, Medal, Timer, Trophy } from 'lucide-react'
import { bestTimes } from '../../app/store.ts'
import { GEOMETRIES } from '../../engine/types.ts'
import { useApp } from '../../ui/context.tsx'
import { useI18n } from '../../i18n/use-i18n.ts'
import { formatDuration, formatWhen } from '../../ui/format.ts'
import './styles.css'

export const HistoryScreen = observer(function HistoryScreen() {
  const { snapshot, store } = useApp()
  const i18n = useI18n()
  const t = i18n.t
  const stats = store.stats()
  const best = bestTimes(snapshot.records)
  const cards = [
    { label: t('history.completed'), value: stats.gamesCompleted, suffix: '', icon: Trophy, tone: 'violet' },
    { label: t('history.playStreak'), value: stats.currentStreak, suffix: t('history.days', { count: stats.currentStreak }), icon: Flame, tone: 'orange' },
    { label: t('history.bestStreak'), value: stats.bestStreak, suffix: t('history.days', { count: stats.bestStreak }), icon: Medal, tone: 'gold' },
    { label: t('history.dailyStreak'), value: stats.dailyStreak, suffix: t('history.days', { count: stats.dailyStreak }), icon: CalendarDays, tone: 'mint' },
  ]

  return (
    <div className="history-page">
      <header className="page-heading"><p className="eyebrow">{t('nav.history')}</p><h1>{t('history.title')}</h1><p>{t('history.subtitle')}</p></header>
      <section className="journey-stats">
        {cards.map(({ label, value, suffix, icon: Icon, tone }) => <div key={label} className={tone}><span className="journey-stat-icon"><Icon size={23} aria-hidden="true" /></span><span>{label}</span><strong>{value}</strong><small>{suffix || t('lobby.preview')}</small></div>)}
      </section>
      <div className="journey-layout">
        <section className="victory-log">
          <h2><CheckCircle2 size={20} aria-hidden="true" />{t('history.recent')}</h2>
          {snapshot.records.length === 0 ? <p className="state state-empty">{t('history.empty')}</p> : (
            <ol>{snapshot.records.slice().reverse().map((record, index) => (
              <li key={`${record.boardUid}:${record.completedAt}`}>
                <span className="victory-marker"><Trophy size={16} aria-hidden="true" /></span>
                <div className="victory-copy"><strong>{GEOMETRIES[record.type].label} · {i18n.difficulty(record.difficulty)}</strong>{record.dailyDate ? <small>{t('history.dailyOn', { date: record.dailyDate })}</small> : <small>{formatWhen(record.completedAt, i18n.locale)}</small>}</div>
                <div className="victory-metrics"><span><Timer size={13} aria-hidden="true" />{formatDuration(record.timeMs)}</span><span>{t('history.mistakes', { count: record.mistakes })}</span><span><Lightbulb size={13} aria-hidden="true" />{record.hintsUsed}</span></div>
                <span className="victory-number">#{snapshot.records.length - index}</span>
              </li>
            ))}</ol>
          )}
        </section>
        <aside className="personal-bests">
          <h2><Award size={20} aria-hidden="true" />{t('history.bestTimes')}</h2>
          {best.length === 0 ? <p className="state state-empty">{t('history.empty')}</p> : <ul>{best.map((item, index) => <li key={`${item.type}:${item.difficulty}`}><span className="best-rank">{index + 1}</span><div><strong>{GEOMETRIES[item.type].label}</strong><small>{i18n.difficulty(item.difficulty)}</small></div><span>{formatDuration(item.timeMs)}</span></li>)}</ul>}
        </aside>
      </div>
    </div>
  )
})
