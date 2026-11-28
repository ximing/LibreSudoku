CREATE TABLE IF NOT EXISTS oidc_identities (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    issuer TEXT NOT NULL,
    sub TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (issuer, sub),
    UNIQUE (user_id, issuer)
);
CREATE TABLE IF NOT EXISTS oidc_transactions (
    state TEXT PRIMARY KEY,
    nonce TEXT NOT NULL,
    pkce_verifier TEXT NOT NULL,
    mode TEXT NOT NULL CHECK (mode IN ('login', 'bind')),
    bind_user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    app_challenge TEXT,
    device_name TEXT NOT NULL DEFAULT '',
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK ((mode = 'bind') = (bind_user_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS oidc_transactions_expiry_idx ON oidc_transactions (expires_at);
CREATE TABLE IF NOT EXISTS oidc_handoffs (
    ticket_hash TEXT PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    mode TEXT NOT NULL CHECK (mode IN ('login', 'bind')),
    app_challenge TEXT NOT NULL,
    device_name TEXT NOT NULL DEFAULT '',
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS oidc_handoffs_expiry_idx ON oidc_handoffs (expires_at);
