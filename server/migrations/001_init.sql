CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY,
    username TEXT UNIQUE,
    display_name TEXT NOT NULL,
    avatar_seed INTEGER NOT NULL DEFAULT 0,
    password_hash TEXT,
    device_key_hash TEXT UNIQUE,
    is_guest BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_login_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_uidx ON users (LOWER(username)) WHERE username IS NOT NULL;

CREATE TABLE IF NOT EXISTS user_sessions (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    refresh_token_hash TEXT NOT NULL UNIQUE,
    device_name TEXT NOT NULL DEFAULT '',
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS user_sessions_user_idx ON user_sessions (user_id);

CREATE TABLE IF NOT EXISTS cloud_saves (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    schema_version INTEGER NOT NULL DEFAULT 1 CHECK (schema_version > 0),
    revision BIGINT NOT NULL DEFAULT 1 CHECK (revision > 0),
    payload JSONB NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
    checksum TEXT NOT NULL,
    device_name TEXT NOT NULL DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS game_scores (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    board_hash TEXT NOT NULL,
    game_type TEXT NOT NULL,
    difficulty TEXT NOT NULL,
    duration_ms BIGINT NOT NULL CHECK (duration_ms >= 1000),
    mistakes INTEGER NOT NULL DEFAULT 0 CHECK (mistakes >= 0),
    hints_used INTEGER NOT NULL DEFAULT 0 CHECK (hints_used >= 0),
    is_daily BOOLEAN NOT NULL DEFAULT FALSE,
    daily_date DATE,
    completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK ((is_daily AND daily_date IS NOT NULL) OR (NOT is_daily AND daily_date IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS game_scores_dedup_uidx ON game_scores (user_id, board_hash, is_daily, COALESCE(daily_date, DATE '1970-01-01'));
CREATE INDEX IF NOT EXISTS game_scores_daily_idx ON game_scores (is_daily, daily_date, duration_ms, mistakes, hints_used, completed_at);
CREATE INDEX IF NOT EXISTS game_scores_classic_idx ON game_scores (game_type, difficulty, duration_ms, mistakes, hints_used, completed_at);

CREATE TABLE IF NOT EXISTS user_stats_summary (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    games_completed INTEGER NOT NULL DEFAULT 0 CHECK (games_completed >= 0),
    current_streak INTEGER NOT NULL DEFAULT 0 CHECK (current_streak >= 0),
    best_streak INTEGER NOT NULL DEFAULT 0 CHECK (best_streak >= 0),
    daily_streak INTEGER NOT NULL DEFAULT 0 CHECK (daily_streak >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
