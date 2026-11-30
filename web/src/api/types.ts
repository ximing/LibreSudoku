export interface User {
  id: string
  username: string | null
  displayName: string
  avatarSeed: number
  isGuest: boolean
  createdAt: string
  oidcLinked: boolean
  hasPassword: boolean
}

export interface AuthResponse {
  accessToken: string
  refreshToken: string
  expiresInSec: number
  user: User
}

export interface Session extends AuthResponse {
  /** Epoch milliseconds when the access token should be refreshed. */
  expiresAt: number
  baseUrl: string
}

export interface Snapshot {
  exists: boolean
  revision: number
  schemaVersion: number
  payload: Record<string, unknown> | null
  checksum: string
  deviceName: string
  updatedAt: string | null
}

export interface LeaderboardEntry {
  rank: number
  userId: string
  displayName: string
  avatarSeed: number
  durationMs: number
  mistakes: number
  hintsUsed: number
  gamesCompleted: number
  currentStreak: number
  bestStreak: number
  dailyStreak: number
  completedAt: string | null
  isMe: boolean
}

export interface Leaderboard {
  board: string
  entries: LeaderboardEntry[]
  myEntry: LeaderboardEntry | null
  totalPlayers: number
  date?: string
  type?: string
  difficulty?: string
}

export interface StatsSummary {
  gamesCompleted: number
  currentStreak: number
  bestStreak: number
  dailyStreak: number
}

export interface ScoreInput {
  boardHash: string
  gameType: string
  difficulty: string
  durationMs: number
  mistakes: number
  hintsUsed: number
  isDaily: boolean
  dailyDate?: string
  statsSummary?: StatsSummary
}

export interface PendingScore extends ScoreInput {
  ownerId: string
}

export function scoreQueueKey(score: Pick<ScoreInput, 'boardHash' | 'isDaily' | 'dailyDate'>): string {
  return `${score.boardHash}\n${score.isDaily ? '1' : '0'}\n${score.dailyDate ?? ''}`
}

/** Keeps the better duration, then mistakes, then hints. A better existing score keeps its play but takes the new summary. */
export function mergePendingScore(pending: readonly PendingScore[], next: PendingScore): PendingScore[] {
  const key = scoreQueueKey(next)
  const index = pending.findIndex((item) => item.ownerId === next.ownerId && scoreQueueKey(item) === key)
  if (index < 0) return [...pending, next]
  const old = pending[index]!
  const oldBetter = old.durationMs < next.durationMs
    || (old.durationMs === next.durationMs && old.mistakes < next.mistakes)
    || (old.durationMs === next.durationMs && old.mistakes === next.mistakes && old.hintsUsed < next.hintsUsed)
  const best: PendingScore = oldBetter ? { ...old, statsSummary: next.statsSummary } : next
  return pending.map((item, itemIndex) => (itemIndex === index ? best : item))
}

export function scoreBody(input: ScoreInput): Record<string, unknown> {
  const body: Record<string, unknown> = {
    boardHash: input.boardHash,
    gameType: input.gameType,
    difficulty: input.difficulty,
    durationMs: Math.max(1000, Math.floor(input.durationMs)),
    mistakes: Math.max(0, Math.floor(input.mistakes)),
    hintsUsed: Math.max(0, Math.floor(input.hintsUsed)),
    isDaily: input.isDaily,
  }
  if (input.isDaily) {
    if (!input.dailyDate) throw new Error('Daily scores need a date')
    body.dailyDate = input.dailyDate
  }
  if (input.statsSummary) {
    const stats = input.statsSummary
    body.statsSummary = {
      gamesCompleted: stats.gamesCompleted,
      currentStreak: stats.currentStreak,
      bestStreak: Math.max(stats.bestStreak, stats.currentStreak),
      dailyStreak: stats.dailyStreak,
    }
  }
  return body
}
