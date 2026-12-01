# LibreSudoku web

A browser client for classic Sudoku. Games, preferences, records, and daily progress stay in this browser. Cloud sign-in is optional and talks to the existing LibreSudoku API.

## Setup

```sh
cd web
corepack enable
pnpm install
pnpm dev
```

The dev server prints a local URL, usually `http://localhost:5173`.

```sh
pnpm test
pnpm typecheck
pnpm lint
pnpm build
pnpm preview
```

`pnpm test` runs Vitest once and then exits.

## Interface and architecture

- The desktop-first interface is available in English and Simplified Chinese. Use the language control in the header; the choice is stored separately as `libresudoku.locale` and does not change saved games.
- The lobby, daily quest, game, journey, and player screens live under `src/pages/`. Shared navigation, dialogs, the board, and saved-game lists live under `src/components/`.
- `AppStore` is an `@rabjs/react` `Service` registered in the app domain with `bindServices`. `I18nService` is a global Service, and account forms use a page-scoped `AccountService`. Components that read Service state use `observer`.
- Styling is modular: design tokens and shared primitives are in `src/styles/`, while each page or shared component imports its own adjacent stylesheet. The layout intentionally targets normal PC widths rather than small mobile screens.

## Production deployment

Web and API ship together in `server/Dockerfile`. Build from the repository root with `docker build -f server/Dockerfile -t libresudoku-server:local .`. The Node/Fastify process serves the compiled web files and API on the same port. Production uses `https://shudu.aimo.plus`; no separate web container or Nginx process is required, and same-origin API calls need no CORS configuration.

## API and CORS

The default API base is `https://shudu.aimo.plus`. Override it at build time with `VITE_API_BASE_URL`, or type another `http`/`https` URL in Account. The value cannot include a username, password, query string, or fragment. Changing the origin drops the saved session so a token from one server is not sent to another.

For a local API:

```sh
# server/.env
CORS_ORIGINS=http://localhost:5173
```

The API listens on `http://localhost:3020` unless `PORT` is changed. `GET /health` should return `{ "status": "ok" }`.

## How to play

- Table: continue, delete, or start a 6×6, 9×9, or 12×12 game at Easy, Moderate, Hard, or Challenge.
- Daily: one 9×9 puzzle for the local calendar date. Monday is Easy, Thursday and Saturday are Hard, and the other days are Moderate. The date seed matches the Android app. The grid does not: this client uses its own generator, so the daily puzzle is not the Android puzzle.
- Input defaults to digit first, matching Android: choose a number, then tap cells. Cell first selects a cell, then a number. Entering the same number again clears that cell. Notes and Erase are the on-screen versions of Android’s long-press actions.
- Board: given digits are fixed. Entered digits use the focus color. The selected row, column, and box are shaded, and matching digits are highlighted. Mistake marks default to row, column, and box conflicts. They can instead compare with the solution, or be turned off. A win is the stored solution, not merely a board without conflicts.
- Notes: N, or the Notes control. Placing a value clears that cell’s notes and the same digit in its row, column, and box. Adding a note counts once; undo restores the marks but not that count.
- Erase: Backspace, Delete, or Erase clears a value or notes in the selected cell. Givens stay. In digit-first mode, Erase arms later cell taps only when the selected cell has nothing to clear, and that mode stays on until Erase is clicked again.
- Undo and redo: Ctrl+Z and Ctrl+Shift+Z, or Ctrl+Y. They restore the board and notes only. They do not roll back time, hint penalties, hints, notes taken, or mistakes, and they do nothing after a win, give-up, or mistake limit.
- Hint: fills the selected empty cell from the solution, adds one hint, and adds 30 seconds. It is not a mistake, and the fill can be undone.
- Pause: P. The timer also stops while this page is hidden or while you are on another view. Tapping the board or a number resumes.
- Mistake limit: off by default. Turn it on to end the game on the third counted mistake. The losing entry stays, and it is not a completion or a score. Give-up and the mistake limit can be restarted. A win cannot. Resetting the timer on restart is on by default and can be turned off.
- 12×12 digits: keys `1`–`9` and `A` `B` `C` for 10, 11, and 12. The keycaps use the same letters.
- Import and export: JSON `{ "type", "puzzle", "solution"? }` or a bare digit string using `0` or `.` for empty cells. Import requires exactly one solution.

Difficulty here is a clue-density target with a unique-solution check. It is not the Android technique rating.

## Cloud

Account can check `/health`, create a guest with `POST /api/v1/auth/one-tap`, register, log in, bind a guest, refresh, log out, edit `displayName` and `avatarSeed`, sync a snapshot, submit a score, and read the daily, classic, and streak leaderboards. Leaderboards load anonymously unless you are signed in.

Sync uploads the Android-shaped payload: `boards`, `savedGames`, `records`, `folders`, `dailyChallengeEntry`, and `dailyCompletedDates`. The checksum is the SHA-256 hex of that payload as compact JSON with sorted object keys and nulls omitted. A `revision_conflict` response keeps both copies until you choose **Keep this device** or **Use cloud copy**. A cloud payload whose checksum does not match is not applied.

A win submits `POST /api/v1/scores` only when you are signed in at that moment. A failed submission stays queued for that account, including across sign-out. The queue keeps the better time, then fewer mistakes, then fewer hints, for the same board hash and daily date. Wins from a signed-out session are not sent later. The server rejects durations under one second, so a faster local win is submitted as 1000 ms. The history screen still shows the local time. Give-up and the mistake limit are not submitted.

Signing out clears the session and sync revision and keeps local games and any queued scores. Changing the server address clears the session, revision, and score queue before the next request. The first sync downloads into an empty library. A missing cloud snapshot does not erase local games. Different nonempty local and cloud saves wait for **Keep this device** or **Use cloud copy**.

Refresh uses one in-flight request, replaces the access token and refresh token together, retries a failed authorized call once, and signs you out when the refresh token is rejected.

Aimo / OIDC is enabled when `/api/auth/oidc/status` advertises `webEnabled: true`. The account page supports signing in and linking an existing account. Older servers keep the button disabled; guest and password login remain available.

Deploy the web app at the root of the server's configured HTTPS `WEB_ORIGIN` (currently the same origin as `OIDC_REDIRECT_URI`). Browser login calls `/api/auth/oidc/web/start`, stores a random PKCE verifier and state in tab-local `sessionStorage`, and redirects to the provider. The server callback returns a 60-second, single-use ticket in the URL fragment. The app removes the fragment, verifies the pending state/server/account, and calls `/api/auth/oidc/web/exchange` to establish its usual session. Login must finish in the initiating tab within 10 minutes. Android's deep-link flow remains supported. Apply server migration `003_web_oidc.sql` before using the new endpoints.

## Storage and security

`localStorage` key `libresudoku.v1` holds preferences, games, records, daily progress, the device key, and the refreshable session. Corrupt JSON or an unknown version is discarded instead of crashing. A version 1 document with a bad game skips that game.

The device key and refresh token are credentials. A static site cannot put them in an HttpOnly cookie by itself, so they live in `localStorage` on this origin. Any script that runs here can read them. This app does not load third-party scripts, analytics, or remote fonts. Do not point the server field at an untrusted origin and then use one-tap or password sign-in: that sends the device key or password to the address you entered. The client does not store an OIDC client secret.

## Limits

- No Killer Sudoku, folders, tutorials, custom editor, or advanced logical hints.
- Web daily puzzles are deterministic but not cross-platform identical to Android.
- Cloud timers are whole seconds. Undo history is local and is cleared when a cloud snapshot replaces this device. Pause is not in the Android save, so a paused game returns as in progress. Give-up and the mistake limit both upload as `completed` plus `giveUp`, so a restored mistake-limit game is shown as given up. Hints are not in the Android record, so a restored game shows zero hints. An Android snapshot can still conflict when its encoded defaults differ from this client's canonical JSON; the app asks which copy to keep.
- Boards this client does not understand, including Killer boards, are kept and sent back on the next upload.
- Mistake marks can be conflicts, a comparison with the solution, or off. Conflicts are the default.
- Sound is off until you turn it on, and a tone plays only after a click or key press. There is no background audio.
- `prefers-reduced-motion` removes animation. The board does not depend on motion.
