# LibreSudoku Web + API

Standalone Node.js 22+, TypeScript, Fastify 5, PostgreSQL, Argon2id passwords,
HS256 access JWTs and rotating opaque refresh tokens. Uses pnpm 10.30.3, matching
Inwit's server/deployment conventions. Android files are independent of this service.

The public Web and Android/API server address is **https://shudu.aimo.plus**. Use this
HTTPS domain in client settings; the origin's port is an infrastructure detail.

```sh
curl https://shudu.aimo.plus/health
```

## Run locally

```sh
cd server
corepack enable
pnpm install --frozen-lockfile
cp .env.example .env
# Edit .env: application DATABASE_URL and a random JWT_SECRET (openssl rand -hex 32).
pnpm migrate
pnpm dev
# Or: pnpm build && pnpm start
curl http://localhost:3020/health
```

Both `/health` and `/healthz` ping PostgreSQL. `PORT` defaults to 3020 and `HOST`
to `0.0.0.0`. `AUTO_MIGRATE=true` applies the SQL files in `migrations/` on startup
under an advisory transaction lock; `false` allows a separate migration job.
The compiled CLI is `node dist/db/migrate.js`. SQL is copied into the image and
resolved relative to the module, so both source and compiled entry points work.

`.env`, `node_modules`, `dist`, and `bin` are gitignored. `.env` is excluded from
the Docker context as well. Environment variables override dotenv values.
Never put superuser credentials in `.env`, Docker files, source, or GitHub.

## Initialize an isolated database (operator only)

The bootstrap tool creates/updates `libresudoku_app` with a random 64-character
alphanumeric password, creates `libresudoku`, grants only database CONNECT and
public-schema USAGE/CREATE plus table/sequence privileges, and writes `.env`
with mode 0600. It preserves the local runtime password and JWT secret when
repeated, synchronizes the role password, and applies migrations **as the app
role**, never as postgres. The app role has no SUPERUSER, CREATEDB, CREATEROLE,
REPLICATION, or BYPASSRLS privilege. No extensions or UUID database functions
are required. Bootstrap is for a dedicated database/role, not shared roles.

```sh
# Supply POSTGRES_ADMIN_PASSWORD through a secret manager or a hidden shell prompt.
# Optional POSTGRES_HOST / POSTGRES_PORT; defaults are 222.128.65.91 / 25432.
pnpm bootstrap
```

The database operator must allow the initialization connection and app-role
connection in `pg_hba.conf`. A missing HBA entry is reported without credentials.
For example, scope `host libresudoku libresudoku_app <client-CIDR> scram-sha-256`
to the deployment host and reload PostgreSQL. The initial target URL uses
`sslmode=disable` as requested: use a trusted private network or configure TLS
and certificates for production transport. Keep admin access separate.

## Deploy on biz (222.128.65.91)

The workflow `.github/workflows/server-docker-build.yml` builds linux/amd64 on
main/master server or web changes, version tags, or manual dispatch and publishes
`ghcr.io/<owner>/libresudoku-server` with stable/latest, branch, SHA and version
tags. It uses GitHub's package-scoped token, no database credentials. Commit
and push the workflow to make the image available; a local commit alone does
not publish an image. For a private package, log into GHCR on biz first.

Copy only `docker-compose.prod.yml` and your securely delivered runtime `.env`
to `/root/apps/libresudoku` on biz, then:

```sh
cd /root/apps/libresudoku
chmod 600 .env
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml run --rm libresudoku-migrate
docker compose -f docker-compose.prod.yml up -d
curl http://127.0.0.1:13017/health
```

`HOST_PORT` defaults to 13017, container port is 3020, and
`LIBRESUDOKU_IMAGE_TAG` defaults to stable. Prefer a specific SHA tag for rollouts
and rollback. A separate migration service must succeed before the API starts;
the API uses `restart: unless-stopped`, a DB-backed health check and bounded logs.
Put HTTPS termination and network access controls in front of the API. The local
build alternative is `docker compose up --build -d` in this directory.

## Combined Web/API image

The Docker build context is the repository root. `server/Dockerfile` builds the server and `web/` separately, then copies the web bundle to `/app/public` in the same runtime image. Fastify serves `/` and static assets on port 3020 alongside `/api/*` and `/health`; no additional web container or Nginx is needed. The existing HTTPS entry proxy for `shudu.aimo.plus` continues forwarding all paths to port 13017.

The HTML entry point revalidates on reload; Vite's hashed `/assets/*` files have immutable caching. Unknown API and asset paths remain errors, and dotfiles are not served. A server-only local checkout works without a `server/public` directory. The GitHub image workflow rebuilds on either server or web changes.

## API contract

JSON request/response keys are camelCase; timestamps are RFC3339 UTC; SQL BIGINT
values are JSON numbers, validated within JavaScript's safe integer range.
Requests reject unknown fields. Every error uses `{ "error": "code", "message":
"human readable" }`, with `serverSnapshot` added on sync conflicts. Common codes:
`invalid_request` (400), `unauthorized` / `invalid_credentials` /
`invalid_refresh_token` (401), `username_taken` / `already_bound` /
`revision_conflict` (409), `payload_too_large` (413), `rate_limited` (429).
The auth family is limited to 30 requests/minute per connection IP; configure a
trusted proxy strategy before serving many users behind one proxy. Proxy headers
are not trusted by default. Native clients need no CORS; `CORS_ORIGINS` accepts
comma-separated exact browser origins. Request bodies/tokens/passwords are never
logged. Default body limit is 32 KiB except the snapshot upload below.

`User = { id, username: string|null, displayName, avatarSeed, isGuest, createdAt }`

`AuthResponse = { accessToken, refreshToken, expiresInSec: 900, user: User }`

| Method / path | Input and behavior | Success |
| --- | --- | --- |
| GET `/health`, `/healthz` | Database ping | 200 `{status:"ok"}` |
| POST `/api/v1/auth/one-tap` | `deviceKey` 16–1024 chars; optional `deviceName`, `displayName`; SHA-256 device key lookup or new guest | 200 AuthResponse |
| POST `/api/v1/auth/register` | `username` 3–24 ASCII letters/digits/underscore, `password` 6–128 chars, optional `displayName`, `deviceName`; Argon2id | 201 AuthResponse |
| POST `/api/v1/auth/login` | `username`, `password`, optional `deviceName`; case-insensitive username | 200 AuthResponse |
| POST `/api/v1/auth/bind` **auth** | `username`, `password`, optional `displayName`; guest-only upgrade preserving id/device key/saves/scores | 200 `{user}` |
| POST `/api/v1/auth/refresh` | `refreshToken`; rotates hash atomically, old token becomes invalid | 200 AuthResponse |
| POST `/api/v1/auth/logout` | `refreshToken`; idempotently revokes its session | 200 `{status:"ok"}` |
| GET `/api/v1/me` **auth** | Current profile | 200 `{user}` |
| PATCH `/api/v1/me` **auth** | At least one of `displayName` (nonblank, ≤64 chars), `avatarSeed` (0…2147483647) | 200 `{user}` |
| GET `/api/v1/sync/snapshot` **auth** | Current account snapshot | 200 Snapshot |
| PUT `/api/v1/sync/snapshot` **auth** | `{baseRevision,schemaVersion,payload,checksum,deviceName?,force?}`; payload must be an object, ≤5 MiB, envelope ≤64 KiB extra | 200 Snapshot, or 409 with `serverSnapshot` |
| POST `/api/v1/scores` **auth** | `{boardHash,gameType,difficulty,durationMs,mistakes?,hintsUsed?,isDaily?,dailyDate?,statsSummary?}` | 200 `{scoreId,improved}` |
| GET `/api/v1/leaderboards/daily` | `date=YYYY-MM-DD` (default UTC today), `limit=1..100` (default 50) | 200 Board with `board:"daily",date` |
| GET `/api/v1/leaderboards/classic` | `type` (default Default9x9), `difficulty` (default Easy), `limit` | 200 Board with `board:"classic",type,difficulty` |
| GET `/api/v1/leaderboards/streak` | `limit` | 200 Board with `board:"streak"` |

**auth** requires `Authorization: Bearer <accessToken>`. All leaderboards accept
optional auth: omitted token is public, invalid supplied token returns 401.
JWTs use fixed HS256, issuer/audience and session validation, expire in 15 minutes.
Opaque refresh tokens expire after 30 days, extended on rotation. Only SHA-256
refresh hashes are stored; logout also immediately invalidates session-bound access
JWTs. One-tap is a possession credential: device keys must be unpredictable,
persisted securely by the client, and never sent to logging/analytics.

`Snapshot = {exists,revision,schemaVersion,payload,checksum,deviceName,updatedAt}`.
Absent: false, revision 0, schemaVersion 1, payload/updatedAt null, other strings
empty. First upload creates revision 1; existing uploads require matching
baseRevision unless force=true and increase revision by one. Account row locking
also prevents two initial uploads from silently overwriting each other. The server
stores the client's checksum as opaque metadata (no canonical JSON hashing implied).

Scores require nonempty boardHash/gameType/difficulty, durationMs≥1000 and
nonnegative counters; dailyDate is required for daily scores and omitted otherwise.
A duplicate per-user board/date retains the better tuple `(durationMs,mistakes,
hintsUsed)` and its completion timestamp, so a later equal score loses ties.
Optional `statsSummary={gamesCompleted,currentStreak,bestStreak,dailyStreak}` is
upserted in the same transaction. bestStreak must be ≥currentStreak.

`Board = {entries: Entry[],myEntry: Entry|null,totalPlayers,...}`.
`Entry = {rank,userId,displayName,avatarSeed,durationMs,mistakes,hintsUsed,
gamesCompleted,currentStreak,bestStreak,dailyStreak,completedAt,isMe}`.
Rank is one-based and deterministic. myEntry is included even outside the requested
top limit. Daily/classic select one best score per user, ordered by duration,
mistakes, hints, completedAt, then userId for stable exact ties. Classic excludes
daily scores. Streak includes all users with summary rows, ordered by dailyStreak,
bestStreak, gamesCompleted descending, updatedAt then userId ascending; its duration
and counters are 0, completedAt is the summary update time. Scores and summaries
are client-reported; these leaderboards do not claim server-verified anti-cheat.

## Verify

```sh
pnpm typecheck
pnpm build
pnpm test
docker build --platform linux/amd64 -f server/Dockerfile -t libresudoku-server:local . # from repository root
```

Tests require `TEST_DATABASE_URL` or `DATABASE_URL` from ignored `.env`. They use
the live dedicated database (no mocks), assert least-privilege app login, and cover
auth/binding, refresh concurrency/replay/revocation, profile isolation, optimistic
snapshot locks/force/size limits, score deduplication and all leaderboards. Each run
uses random account/device prefixes and deletes its own users in teardown, cascading
sessions/saves/scores/stats; no preexisting account is modified. Credentials never
appear in snapshots, committed files or test logs.

### Web OIDC sign-in

The status endpoint advertises `webEnabled` separately from mobile `enabled`. Deploy the web app at the root of HTTPS `WEB_ORIGIN`, on the same origin as `OIDC_REDIRECT_URI`. Existing OIDC provider settings and callback URI remain valid. Apply migration `003_web_oidc.sql` (via `pnpm migrate` or the normal deployment migration job) when upgrading.

`POST /api/auth/oidc/web/start` accepts `origin`, `appChallenge` (S256), optional `deviceName`, and `mode` (`login` or `bind`). Binding requires a bearer session. Only the configured web origin is accepted. The shared provider callback redirects to `WEB_ORIGIN/#oidc_ticket=…&oidc_state=…`; failures return `oidc_error` with the state. No session tokens appear in the URL. `POST /api/auth/oidc/web/exchange` accepts `ticket` and `appVerifier` and issues the usual access/refresh session. Tickets expire after 60 seconds and can only be consumed once. The browser holds its verifier in tab-local session storage and checks state before exchanging. Mobile endpoints and the legacy browser start remain compatible.
