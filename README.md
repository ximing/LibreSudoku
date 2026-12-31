# LibreSudoku

**[Play in your browser](https://shudu.aimo.plus/)** · [HarmonyOS client](harmony/README.md) · [Web build](web/README.md) · [Screenshots](https://ximing.ren/works/libresudoku/)

This fork of [Libre-Sudoku](https://github.com/kaajjo/Libre-Sudoku) keeps the Android app and adds a native HarmonyOS client, a web version and optional cloud sync. Start a classic or Killer puzzle in the browser. You can play locally without an account.

**[直接试玩网页版](https://shudu.aimo.plus/)** · [鸿蒙原生版](harmony/README.md) · [折叠屏图集](https://ximing.ren/works/libresudoku/)

这个版本在原有 Android 工程上增加了鸿蒙和网页客户端。先选经典或杀手数独，卡住时可以跟着提示看推理过程。本地对局无需账号，登录后可选择同步进度。

## Play at your own pace

- **Classic & Killer Sudoku:** 6×6, 9×9, and 12×12 boards with Easy, Moderate, Hard, and Challenge difficulty. Classic generation uses DLX uniqueness checks and a versioned logical rating policy.
- **Daily challenge:** a deterministic, date-seeded 9×9 puzzle, a live progress card, and daily streak tracking.
- **Tools for learning:** notes, undo/redo, hints, technique tutorials, custom puzzle creation, and puzzle-file import/export.
- **Your puzzle library:** resume unfinished games, organize folders, review game history, and track completion counts, times, and win streaks.

## A little game craft

The tab-free, full-screen lobby puts your current puzzle and Play controls first. The ceramic tabletop board has alternating box shading (3×3 boxes on a classic 9×9 board), sculpted 3D keycaps, tactile buttons, and carefully spaced typography.

Monet dynamic color, custom palettes, and Light / Dark / AMOLED themes carry through the lobby, board, sheets, and account screens. Adaptive board sizing keeps play controls stable and the game stage free of scrolling on supported phone and wide foldable viewports, including the 1.4:1 HUAWEI Pura X Max. Small screens and larger text retain scrollable supporting screens.

Completing a row, column, or box sends a light-wave shimmer across the board. Digits spring into place; mistakes shake the affected cell and heart; wins bring celebratory confetti. Bespoke tabletop sound effects can be turned off in Gameplay settings.

## Optional cloud, Aimo SSO & leaderboards

Everyday play and local saves work without an account or connection. Cloud features connect to **[shudu.aimo.plus](https://shudu.aimo.plus)** by default; the Account screen also accepts your own server address.

Choose the sign-in method that suits you:

- **Aimo SSO:** one tap opens your browser for the shared Keycloak-backed Aimo account. Existing guest or password accounts can link Aimo while keeping their progress.
- **Quick guest start:** create or restore a device-linked guest account without a password.
- **Username & password:** register, sign in, or bind credentials to a guest account.

Aimo sign-in appears when the selected server advertises OIDC support. Servers without OIDC continue to offer guest and password login. The Android app uses a random PKCE verifier and a SHA-256 challenge, persists the pending handoff across process recreation, and exchanges a short-lived callback ticket. No OIDC client secret belongs in the APK.

Cloud backup and restore include puzzles, saves, folders, records, and daily challenge state. Revision-based optimistic locking surfaces conflicts so you can choose which copy to keep. Daily, Fastest, and Streak leaderboards show global standings and your rank.

**Privacy & connectivity:** local Room storage and DataStore remain the foundation. Internet access is used for optional account, sync, and leaderboard requests; browser SSO also contacts the identity provider. Signing in attempts a sync, and cloud play can submit eligible scores. Review the server you choose before uploading your progress. The app does not check for app updates or download APKs.

## Project map

| Path | Responsibility |
| --- | --- |
| `app/` | Android app: Compose screens, Hilt ViewModels, navigation |
| `app/src/main/java/com/kaajjo/libresudoku/core/` | Puzzle generation/rating, daily challenges, cloud API and sync policy |
| `app/src/main/java/com/kaajjo/libresudoku/data/` | Room database, repositories, DataStore preferences |
| `app/src/main/java/com/kaajjo/libresudoku/ui/` | Game lobby, board, account, leaderboards, learning and settings |
| `app/src/test/` | Generator, daily challenge, persistence and cloud regression tests |
| `Color-Picker/` | Compose color picker module |
| `server/` | Optional Node.js / Fastify / PostgreSQL cloud backend |
| `web/` | Offline-first React / TypeScript browser client with optional cloud sync |
| `.github/workflows/` | Android automation and server container publishing |

The Android app uses Kotlin coroutines and reactive state flows, Room for puzzles and game records, DataStore for preferences and cloud session state, OkHttp for HTTP, and MaterialKolor for theme palettes. The optional backend is independent of the Android build.

## Build Android

Requirements: **JDK 17**, an Android SDK with **API 35**, and Android Studio or the command-line SDK tools. The app supports **Android 8.0 / API 26 and newer**.

```sh
git clone https://github.com/ximing/LibreSudoku.git
cd LibreSudoku
# Point ANDROID_HOME at your Android SDK, or set sdk.dir in local.properties.
./gradlew assembleDebug testDebugUnitTest
```

The debug APK is written to `app/build/outputs/apk/debug/`. For a quick compilation and test pass:

```sh
./gradlew compileDebugKotlin testDebugUnitTest
```

Open the repository in Android Studio to run the app on an emulator or device. No cloud server, OIDC configuration, or account is required to build or play locally.

## Build and play on the web

The browser client requires **Node.js 22+** and **pnpm 10.30.3**. It supports local offline play by default; cloud sign-in, sync, scores, and leaderboards are optional.

```sh
cd web
pnpm install --frozen-lockfile
pnpm dev
```

Run the web checks with:

```sh
pnpm lint
pnpm test
pnpm build
```

Set `VITE_API_BASE_URL` to change the default cloud endpoint. For a separate local web origin, add that origin (for example `http://localhost:5173`) to the server's `CORS_ORIGINS`. The production web client is served at **https://shudu.aimo.plus** by the same container as the API. GitHub Actions builds and publishes the combined image on server or web changes. See [web/README.md](web/README.md) for controls, import/export, persistence, cloud behavior, and current browser limitations.

## Run your own cloud server

The backend requires **Node.js 22+**, **pnpm 10.30.3**, and PostgreSQL. Use a dedicated application database role and supply your own runtime secrets.

```sh
cd server
corepack enable
pnpm install --frozen-lockfile
cp .env.example .env
# Set DATABASE_URL and a strong JWT_SECRET in .env.
pnpm migrate
pnpm dev
```

The development API listens on port **3020** by default. Set the reachable server URL in the Android Account screen, then test the connection. Use HTTPS for public deployments.

Production Docker Compose runs the migration job before the API and defaults to host port **13017**. The [server image workflow](.github/workflows/server-docker-build.yml) publishes `ghcr.io/<owner>/libresudoku-server` images through GitHub Actions, with stable/latest, SHA, branch, and version tags.

See **[server/README.md](server/README.md)** for environment variables, database setup, Docker deployment, migrations, health checks, and API details. Configure Keycloak/OIDC on the backend and its identity provider for SSO; the browser handoff returns to Android at `libresudoku://oidc/callback`. The server's `/api/auth/oidc/status` response controls whether the app offers SSO.

## Contributing & translations

Bug reports, accessibility improvements, puzzle tests, and translations are welcome. Run the Android unit tests before submitting code changes. Server work has its own typecheck, tests, and build commands documented in [server/README.md](server/README.md).

Translations are coordinated through [Hosted Weblate](https://hosted.weblate.org/engage/libresudoku/). New user-facing text should use Android string resources.

## Credits

- **[Libre-Sudoku by kaajjo](https://github.com/kaajjo/Libre-Sudoku)** — the upstream application and its contributors.
- **[QQWing](https://github.com/stephenostermiller/qqwing)** — Sudoku generator and solver, modified for this project.
- **[Tachiyomi](https://github.com/tachiyomiorg/tachiyomi)**.
- **[Seal](https://github.com/JunkFood02/Seal)**.
- **[Open Sudoku](https://gitlab.com/opensudoku/opensudoku)**.
- **[Privacy Friendly Sudoku](https://github.com/SecUSo/privacy-friendly-sudoku)**.
- All translators, testers, and open-source library authors who make this project possible.

## License

LibreSudoku is free software under the **[GNU General Public License v3.0](LICENSE)**. Upstream attribution and license notices are retained.
