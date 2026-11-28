import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { z } from 'zod';
import { Auth } from './auth.js';
import { transaction } from './db/pool.js';

const count = z.number().int().min(0).max(2147483647);
const safeInteger = z.number().int().min(1000).max(Number.MAX_SAFE_INTEGER);
const shortText = (max: number) => z.string().trim().min(1).max(max).refine(v => !v.includes('\0'));
const statsSchema = z.object({ gamesCompleted: count, currentStreak: count, bestStreak: count, dailyStreak: count }).strict()
  .refine(v => v.bestStreak >= v.currentStreak, 'bestStreak must be at least currentStreak');
export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => {
  const d = new Date(`${v}T00:00:00.000Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10) === v && v >= '0001-01-01';
}, 'Use a valid ISO calendar date');

export function scoreRoutes(app: FastifyInstance, pool: pg.Pool, auth: Auth) {
  app.post('/api/v1/scores', { preHandler: async r => { await auth.authenticate(r); } }, async request => {
    const body = z.object({ boardHash: shortText(128), gameType: shortText(64), difficulty: shortText(32), durationMs: safeInteger,
      mistakes: count.default(0), hintsUsed: count.default(0), isDaily: z.boolean().default(false), dailyDate: dateSchema.optional(), statsSummary: statsSchema.optional(),
    }).strict().refine(v => v.isDaily === (v.dailyDate !== undefined), 'dailyDate is required only for daily scores').parse(request.body);
    return transaction(pool, async client => {
      const params = [randomUUID(), auth.id(request), body.boardHash, body.gameType, body.difficulty, body.durationMs, body.mistakes, body.hintsUsed, body.isDaily, body.dailyDate ?? null];
      const result = await client.query(`INSERT INTO game_scores(id,user_id,board_hash,game_type,difficulty,duration_ms,mistakes,hints_used,is_daily,daily_date)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
        ON CONFLICT(user_id,board_hash,is_daily,(COALESCE(daily_date,DATE '1970-01-01'))) DO UPDATE
        SET duration_ms=EXCLUDED.duration_ms,mistakes=EXCLUDED.mistakes,hints_used=EXCLUDED.hints_used,completed_at=EXCLUDED.completed_at
        WHERE (EXCLUDED.duration_ms,EXCLUDED.mistakes,EXCLUDED.hints_used)<(game_scores.duration_ms,game_scores.mistakes,game_scores.hints_used)
        RETURNING id`, params);
      let id = result.rows[0]?.id as string | undefined;
      if (!id) {
        const existing = await client.query(`SELECT id FROM game_scores WHERE user_id=$1 AND board_hash=$2 AND is_daily=$3 AND COALESCE(daily_date,DATE '1970-01-01')=COALESCE($4::date,DATE '1970-01-01')`, [auth.id(request), body.boardHash, body.isDaily, body.dailyDate ?? null]);
        id = existing.rows[0].id;
      }
      if (body.statsSummary) {
        const stats = body.statsSummary;
        await client.query(`INSERT INTO user_stats_summary(user_id,games_completed,current_streak,best_streak,daily_streak) VALUES($1,$2,$3,$4,$5)
          ON CONFLICT(user_id) DO UPDATE SET games_completed=EXCLUDED.games_completed,current_streak=EXCLUDED.current_streak,best_streak=EXCLUDED.best_streak,daily_streak=EXCLUDED.daily_streak,updated_at=NOW()`, [auth.id(request), stats.gamesCompleted, stats.currentStreak, stats.bestStreak, stats.dailyStreak]);
      }
      return { scoreId: id, improved: Boolean(result.rowCount) };
    });
  });

  for (const board of ['daily','classic','streak'] as const) {
    app.get(`/api/v1/leaderboards/${board}`, { preHandler: async r => { await auth.authenticate(r, true); } }, async request => leaderboard(pool, auth, request, board));
  }
}

async function leaderboard(pool: pg.Pool, auth: Auth, request: FastifyRequest, board: 'daily' | 'classic' | 'streak') {
  const limitSchema = z.coerce.number().int().min(1).max(100).default(50);
  const query: { limit: number; date?: string; type?: string; difficulty?: string } = board === 'daily'
    ? z.object({ date: dateSchema.default(new Date().toISOString().slice(0,10)), limit: limitSchema }).strict().parse(request.query)
    : board === 'classic'
      ? z.object({ type: shortText(64).default('Default9x9'), difficulty: shortText(32).default('Easy'), limit: limitSchema }).strict().parse(request.query)
      : z.object({ limit: limitSchema }).strict().parse(request.query);
  let me = '';
  if (request.headers.authorization) me = auth.id(request);
  const params: unknown[] = [query.limit, me];
  let best: string, order: string;
  if (board === 'streak') {
    best = `SELECT u.id user_id,u.display_name,u.avatar_seed,0::bigint duration_ms,0 mistakes,0 hints_used,s.games_completed,s.current_streak,s.best_streak,s.daily_streak,s.updated_at completed_at FROM user_stats_summary s JOIN users u ON u.id=s.user_id`;
    order = 'daily_streak DESC,best_streak DESC,games_completed DESC,completed_at ASC,user_id ASC';
  } else {
    const filter = board === 'daily' ? 'g.is_daily=true AND g.daily_date=$3::date' : 'g.is_daily=false AND g.game_type=$3 AND g.difficulty=$4';
    if ('date' in query) params.push(query.date);
    else if ('type' in query) params.push(query.type, query.difficulty);
    // One best result per player, even if multiple board hashes are submitted.
    best = `SELECT DISTINCT ON(g.user_id) g.user_id,u.display_name,u.avatar_seed,g.duration_ms,g.mistakes,g.hints_used,COALESCE(s.games_completed,0) games_completed,COALESCE(s.current_streak,0) current_streak,COALESCE(s.best_streak,0) best_streak,COALESCE(s.daily_streak,0) daily_streak,g.completed_at
      FROM game_scores g JOIN users u ON u.id=g.user_id LEFT JOIN user_stats_summary s ON s.user_id=u.id WHERE ${filter}
      ORDER BY g.user_id,g.duration_ms,g.mistakes,g.hints_used,g.completed_at,g.id`;
    order = 'duration_ms ASC,mistakes ASC,hints_used ASC,completed_at ASC,user_id ASC';
  }
  const result = await pool.query(`WITH best AS (${best}),ranked AS (SELECT *,ROW_NUMBER() OVER(ORDER BY ${order}) rank,COUNT(*) OVER() total_players FROM best)
    SELECT * FROM ranked WHERE rank<=$1 OR user_id::text=$2 ORDER BY rank`, params);
  const entries = result.rows.map(row => ({ rank: Number(row.rank), userId: row.user_id as string, displayName: row.display_name as string,
    avatarSeed: row.avatar_seed as number, durationMs: Number(row.duration_ms), mistakes: row.mistakes as number, hintsUsed: row.hints_used as number,
    gamesCompleted: row.games_completed as number, currentStreak: row.current_streak as number, bestStreak: row.best_streak as number,
    dailyStreak: row.daily_streak as number, completedAt: (row.completed_at as Date).toISOString(), isMe: row.user_id === me }));
  return { board, ...('date' in query ? { date: query.date } : {}), ...('type' in query ? { type: query.type, difficulty: query.difficulty } : {}),
    entries: entries.filter(e => e.rank <= query.limit), myEntry: entries.find(e => e.isMe) ?? null, totalPlayers: Number(result.rows[0]?.total_players ?? 0) };
}
