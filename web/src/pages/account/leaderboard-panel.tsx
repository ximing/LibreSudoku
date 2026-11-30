import { observer } from '@rabjs/react'
import { Crown, Medal, Trophy } from 'lucide-react'
import { DIFFICULTIES, GAME_TYPES, GEOMETRIES } from '../../engine/types.ts'
import { useApp } from '../../ui/context.tsx'
import { useI18n } from '../../i18n/use-i18n.ts'
import { formatDuration } from '../../ui/format.ts'

export const LeaderboardPanel = observer(function LeaderboardPanel() {
  const { store, snapshot } = useApp()
  const i18n = useI18n()
  const t = i18n.t
  const board = snapshot.leaderboard
  return (
    <section className="account-panel leaderboard-panel">
      <div className="leaderboard-heading"><div><h2><Trophy size={20} aria-hidden="true" />{t('account.leaderboards')}</h2><p>{board.data ? t('common.players', { count: board.data.totalPlayers }) : ''}</p></div><div className="leaderboard-tabs">{(["daily", "classic", "streak"] as const).map((kind) => <button key={kind} type="button" aria-pressed={board.kind === kind} onClick={() => void store.loadLeaderboard({ kind })}>{t(`account.${kind}Board`)}</button>)}</div></div>
      <div className="leaderboard-filters">
        {board.kind === 'daily' ? <label>{t('account.date')}<input type="date" value={board.date} onChange={(event) => void store.loadLeaderboard({ date: event.target.value })} /></label> : null}
        {board.kind === 'classic' ? <><label>{t('account.type')}<select value={board.type} onChange={(event) => void store.loadLeaderboard({ type: event.target.value as typeof board.type })}>{GAME_TYPES.map((type) => <option key={type} value={type}>{GEOMETRIES[type].label}</option>)}</select></label><label>{t('account.leaderboardDifficulty')}<select value={board.difficulty} onChange={(event) => void store.loadLeaderboard({ difficulty: event.target.value as typeof board.difficulty })}>{DIFFICULTIES.map((item) => <option key={item} value={item}>{i18n.difficulty(item)}</option>)}</select></label></> : null}
      </div>
      {board.loading ? <div className="state" role="status">{t('account.loadingLeaderboard')}</div> : null}
      {board.error ? <div className="state" role="alert">{board.error}<button type="button" className="button small" onClick={() => void store.loadLeaderboard()}>{t('common.retry')}</button></div> : null}
      {board.data && !board.loading ? (board.data.entries.length === 0 ? <p className="state state-empty">{t('account.emptyLeaderboard')}</p> : <><p className="rank-copy">{board.data.myEntry ? t('common.rank', { rank: board.data.myEntry.rank }) : t('common.noRank')}</p><ol className="leaderboard-list">{board.data.entries.map((entry) => <li key={`${entry.userId}:${entry.rank}`} className={entry.isMe ? 'me' : ''}><span className="leader-rank">{entry.rank <= 3 ? entry.rank === 1 ? <Crown size={19} aria-hidden="true" /> : <Medal size={18} aria-hidden="true" /> : `#${entry.rank}`}</span><strong>{entry.displayName}</strong><span>{board.kind === 'streak' ? t('account.dailyScore', { count: entry.dailyStreak }) : formatDuration(entry.durationMs)}</span></li>)}</ol></>) : null}
    </section>
  )
})
