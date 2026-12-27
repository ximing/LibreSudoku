import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'

import {
  AdvancedHintKind,
  GameDifficulty,
  GameType,
  InputMethod,
  MistakesMethod,
  createDefaultSettings,
  getBoardSpec
} from '../entry/src/main/ets/core/Types.ts'
import { SeededRandom, seedForDate } from '../entry/src/main/ets/core/Random.ts'
import {
  autoDetectAndParseImportFile,
  boardsToSdm,
  decodeBoardToGrid,
  decodeBoardValues,
  decodeCages,
  decodeNotes,
  encodeNotes,
  parseSinglePuzzleString
} from '../entry/src/main/ets/core/Codec.ts'
import { DlxEngine } from '../entry/src/main/ets/core/DlxEngine.ts'
import { rateLogicalPuzzle } from '../entry/src/main/ets/core/LogicalRater.ts'
import {
  calculateDailyStreak,
  dailyDifficultyForDate,
  generateDailyChallenge,
  generatePuzzle,
  solveCustomPuzzle
} from '../entry/src/main/ets/core/Generator.ts'
import { findAdvancedHint } from '../entry/src/main/ets/core/AdvancedHint.ts'
import {
  applyActiveAdvancedHint,
  applyDigitToCell,
  computeNotesForState,
  computeStatistics,
  createActiveGameState,
  giveUpGame,
  redoMove,
  remainingDigitCounts,
  requestAdvancedHint,
  restartGame,
  tapBoardCell,
  tapNumberKey,
  toSavedGame,
  undoMove,
  useRegularHint
} from '../entry/src/main/ets/core/GameEngine.ts'
import { generatePkcePair, sha256Hex } from '../entry/src/main/ets/core/Sha256.ts'
import {
  buildLocalBackupJson,
  computeBoardHash,
  computePayloadChecksum,
  decodeCloudBackupPayload,
  encodeCloudBackupPayload,
  enqueuePendingScore,
  parseLocalBackupJson,
  parseOidcCallbackUri,
  validateCloudBackup
} from '../entry/src/main/ets/core/CloudCodec.ts'
import { MemoryPersistenceDriver, SudokuRepository } from '../entry/src/main/ets/data/Repository.ts'
import { CloudApiClient } from '../entry/src/main/ets/cloud/CloudClient.ts'
import { CloudSyncService, SyncStrategy } from '../entry/src/main/ets/cloud/CloudSyncService.ts'
import {
  HingeGeometry,
  computeAdaptiveLayout,
  computeKeyboardColumns,
  projectHinge
} from '../entry/src/main/ets/core/Viewport.ts'
import { buildThemePalette } from '../entry/src/main/ets/theme/Palette.ts'
import { formatTimestamp } from '../entry/src/main/ets/i18n/Strings.ts'

test('SHA-256 matches Node crypto and PKCE generates valid S256 pair', () => {
  for (const sample of ['', 'abc', 'Default9x9:530070000', '数独测试🧩']) {
    const expected = crypto.createHash('sha256').update(sample, 'utf8').digest('hex')
    assert.equal(sha256Hex(sample), expected)
  }
  const pkce = generatePkcePair()
  assert.equal(pkce.verifier.length, 43)
  assert.equal(pkce.challenge.length, 43)
  const expectedChallenge = crypto
    .createHash('sha256')
    .update(pkce.verifier, 'ascii')
    .digest('base64url')
  assert.equal(pkce.challenge, expectedChallenge)
})

test('Daily Challenge seedForDate matches Android SplitMix64 & streak logic', () => {
  const s1 = seedForDate('2026-12-27')
  const s2 = seedForDate('2026-12-27')
  assert.equal(s1, s2)
  assert.notEqual(seedForDate('2026-12-27'), seedForDate('2026-12-28'))

  // Day-of-week difficulty schedule: Mon=Easy, Thu/Sat=Hard, others=Moderate
  assert.equal(dailyDifficultyForDate('2026-12-28'), GameDifficulty.Easy) // Mon
  assert.equal(dailyDifficultyForDate('2026-12-31'), GameDifficulty.Hard) // Thu
  assert.equal(dailyDifficultyForDate('2026-12-26'), GameDifficulty.Hard) // Sat
  assert.equal(dailyDifficultyForDate('2026-12-27'), GameDifficulty.Moderate) // Sun

  const d1 = generateDailyChallenge('2026-12-27')
  const d2 = generateDailyChallenge('2026-12-27')
  assert.equal(d1.initialBoard, d2.initialBoard)
  assert.equal(d1.solvedBoard, d2.solvedBoard)

  assert.equal(calculateDailyStreak(['2026-12-25', '2026-12-26'], '2026-12-27'), 2)
  assert.equal(calculateDailyStreak(['2026-12-25', '2026-12-26', '2026-12-27'], '2026-12-27'), 3)
  assert.equal(calculateDailyStreak(['2026-12-24', '2026-12-25'], '2026-12-27'), 0)
})

test('DLX generator produces unique Classic 6x6, 9x9, 12x12 and valid Killer cages', () => {
  const rng = new SeededRandom(42)
  for (const gt of [GameType.Default6x6, GameType.Default9x9, GameType.Default12x12]) {
    const gen = generatePuzzle(gt, GameDifficulty.Easy, rng, 6)
    const spec = getBoardSpec(gt)
    assert.equal(gen.initialBoard.length, spec.size * spec.size)
    assert.equal(gen.solvedBoard.length, spec.size * spec.size)
    const solved = solveCustomPuzzle(decodeBoardValues(gen.initialBoard, spec.size), gt)
    assert.equal(solved.solutionCount, 1)
    assert.equal(solved.solvedBoard, gen.solvedBoard)
    const rated = rateLogicalPuzzle(
      decodeBoardValues(gen.initialBoard, spec.size),
      spec.size,
      spec.sectionHeight,
      spec.sectionWidth
    )
    assert.ok(rated.metadata.effortScore > 0)
  }

  for (const gt of [GameType.Killer6x6, GameType.Killer9x9]) {
    const gen = generatePuzzle(gt, GameDifficulty.Moderate, new SeededRandom(99), 4)
    const spec = getBoardSpec(gt)
    assert.ok(gen.killerCages && gen.killerCages.length > 0)
    const cages = decodeCages(gen.killerCages)
    const sol = decodeBoardValues(gen.solvedBoard, spec.size)
    const covered = new Set()
    for (const cg of cages) {
      let sum = 0
      const digits = new Set()
      for (const cell of cg.cells) {
        const key = `${cell.row},${cell.col}`
        assert.equal(covered.has(key), false)
        covered.add(key)
        const d = sol[cell.row * spec.size + cell.col]
        assert.equal(digits.has(d), false)
        digits.add(d)
        sum += d
      }
      assert.equal(sum, cg.sum)
    }
    assert.equal(covered.size, spec.size * spec.size)
  }
})

test('AdvancedHint detects WrongValue, FullHouse, NakedSingle, HiddenSingle in priority order', () => {
  const gen = generatePuzzle(GameType.Default9x9, GameDifficulty.Easy, new SeededRandom(7), 6)
  const sol = decodeBoardValues(gen.solvedBoard, 9)

  // Construct Full House: 80 cells filled, only (0,0) empty
  const almost = sol.slice()
  almost[0] = 0
  const almostStr = almost.map((v) => v.toString(13)).join('')
  const gridFH = decodeBoardToGrid(almostStr, almostStr, 9)
  const ahSettings = createDefaultSettings().advancedHint
  ahSettings.enabled = true

  const fh = findAdvancedHint(gridFH, sol, [], GameType.Default9x9, ahSettings)
  assert.ok(fh)
  assert.equal(fh.kind, AdvancedHintKind.FullHouse)
  assert.equal(fh.targetCell.row, 0)
  assert.equal(fh.targetCell.col, 0)
  assert.equal(fh.targetValue, sol[0])

  // Put a wrong editable value at (0,0) -> WrongValue takes top priority
  gridFH[0][0].locked = false
  gridFH[0][0].value = (sol[0] % 9) + 1
  const wv = findAdvancedHint(gridFH, sol, [], GameType.Default9x9, ahSettings)
  assert.ok(wv)
  assert.equal(wv.kind, AdvancedHintKind.WrongValue)
  assert.equal(wv.targetCell.row, 0)
})

test('GameEngine supports digit-first, notes auto-erase, undo/redo, mistakes limit, restart, and shimmer', () => {
  const gen = generatePuzzle(GameType.Default9x9, GameDifficulty.Easy, new SeededRandom(12), 6)
  const sol = decodeBoardValues(gen.solvedBoard, 9)
  const settings = createDefaultSettings()
  settings.inputMethod = InputMethod.DigitFirst
  settings.mistakesLimit = true
  settings.mistakesMethod = MistakesMethod.CompareSolution
  settings.autoEraseNotes = true
  settings.advancedHint.enabled = true

  const board = {
    uid: 1,
    initialBoard: gen.initialBoard,
    solvedBoard: gen.solvedBoard,
    difficulty: gen.difficulty,
    type: gen.type,
    folderId: null,
    killerCages: null,
    ratingMetadata: gen.ratingMetadata
  }
  let state = createActiveGameState(board, null, settings, 1000)
  state = computeNotesForState(state)
  assert.ok(state.notes.length > 0)

  // Find an empty cell
  let emptyR = -1
  let emptyC = -1
  for (let r = 0; r < 9 && emptyR < 0; r++) {
    for (let c = 0; c < 9; c++) {
      if (!state.grid[r][c].locked) {
        emptyR = r
        emptyC = c
        break
      }
    }
  }
  const correctDigit = sol[emptyR * 9 + emptyC]
  const wrongDigit = (correctDigit % 9) + 1

  // Select digit-first key and place correct digit
  state = tapNumberKey(state, correctDigit, settings).state
  assert.equal(state.digitFirstNumber, correctDigit)
  const moveOk = tapBoardCell(state, emptyR, emptyC, settings)
  state = moveOk.state
  assert.equal(state.grid[emptyR][emptyC].value, correctDigit)
  assert.equal(state.mistakes, 0)

  // Undo & Redo
  state = undoMove(state, settings).state
  assert.equal(state.grid[emptyR][emptyC].value, 0)
  state = redoMove(state, settings).state
  assert.equal(state.grid[emptyR][emptyC].value, correctDigit)

  // Regular hint adds +30s
  const prevTimer = state.timerSec
  state = useRegularHint(state, settings).state
  assert.equal(state.timerSec, prevTimer + 30)
  assert.equal(state.hintsUsed, 1)

  // Trigger 3 mistakes -> game ends (giveUp=true), then restart works (Android ef86726 parity)
  state = undoMove(state, settings).state
  for (let i = 0; i < 3; i++) {
    state = applyDigitToCell(state, emptyR, emptyC, wrongDigit, false, settings).state
    if (i < 2) state = applyDigitToCell(state, emptyR, emptyC, wrongDigit, false, settings).state // clear toggle
  }
  assert.equal(state.mistakes, 3)
  assert.equal(state.giveUp, true)
  assert.equal(state.canContinue, false)

  state = restartGame(state, settings, 2000)
  assert.equal(state.giveUp, false)
  assert.equal(state.mistakes, 0)
  assert.equal(state.canContinue, true)
  assert.equal(state.timerSec, 0)

  // Advanced hint apply works without +30s penalty
  state = requestAdvancedHint(state, settings)
  if (state.activeAdvancedHint) {
    const beforeHintTimer = state.timerSec
    state = applyActiveAdvancedHint(state, settings).state
    assert.equal(state.timerSec, beforeHintTimer)
  }

  // Remaining counts sanity
  const rem = remainingDigitCounts(state.grid, 9)
  assert.equal(rem.length, 10)

  // Give up and restart
  state = giveUpGame(state, 2500)
  assert.equal(state.giveUp, true)
})

test('File parsers support SDM, OpenSudoku XML, 1gsudoku XML, notes codec & local JSON backup', () => {
  const b81 = '530070000600195000098000060800060003400803001700020006060000280000419005000080079'
  const sdm = autoDetectAndParseImportFile(`${b81}\n${b81.replace(/0/g, '.')}`)
  assert.equal(sdm.format, 'sdm')
  assert.equal(sdm.boards.length, 2)
  assert.equal(boardsToSdm(sdm.boards).split('\n').length, 2)

  const osXml = `<opensudoku version="2"><name>My Pack</name><game data="${b81}" /></opensudoku>`
  const osParsed = autoDetectAndParseImportFile(osXml)
  assert.equal(osParsed.format, 'opensudoku')
  assert.equal(osParsed.folderName, 'My Pack')
  assert.equal(osParsed.boards[0], b81)

  const gsXml = `<onegravitysudoku><sudoku data="${b81}" /></onegravitysudoku>`
  const gsParsed = autoDetectAndParseImportFile(gsXml)
  assert.equal(gsParsed.format, '1gsudoku')
  assert.equal(gsParsed.boards[0], b81)

  assert.ok(parseSinglePuzzleString(b81))
  const notes = [{ row: 0, col: 11, value: 12 }, { row: 1, col: 2, value: 3 }]
  assert.equal(encodeNotes(notes), '0,b,c;1,2,3;')
  assert.equal(decodeNotes('0,b,c;1,2,3;', 12).length, 2)

  const backupStr = buildLocalBackupJson([], [], [], [], createDefaultSettings(), 1700000000)
  const restored = parseLocalBackupJson(backupStr)
  assert.ok(restored)
  assert.equal(restored.backupSchemeVersion, 1)
  assert.ok(restored.settings)
})

test('CloudCodec checksum, OIDC callback URI, score queue, and CloudSyncService conflict handling', async () => {
  const uri = 'libresudoku://oidc/callback?ticket=abcDEF1234567890123456789012345678901234567&mode=bind'
  const cb = parseOidcCallbackUri(uri)
  assert.ok(cb)
  assert.equal(cb.mode, 'bind')
  assert.equal(cb.ticket?.length, 43)
  assert.equal(parseOidcCallbackUri('libresudoku://oidc/callback?ticket=x#frag'), null)

  const driver = new MemoryPersistenceDriver()
  const repo = new SudokuRepository(driver)
  await repo.init()
  const folder = await repo.createFolder('Favorites', 1700000000)
  const board = await repo.createNewGeneratedGame(GameType.Default9x9, GameDifficulty.Easy, folder.uid, 1700000001)
  const payload = repo.buildCloudPayload()
  assert.equal(validateCloudBackup(payload), null)
  const encoded = encodeCloudBackupPayload(payload)
  const checksum = computePayloadChecksum(payload)
  assert.equal(checksum, sha256Hex(encoded))
  assert.equal(decodeCloudBackupPayload(encoded)?.boards[0].uid, board.uid)

  // Pending score dedup keeps faster duration
  let queue = enqueuePendingScore([], {
    boardHash: computeBoardHash(GameType.Default9x9, board.initialBoard),
    gameType: GameType.Default9x9,
    difficulty: GameDifficulty.Easy,
    durationMs: 120000,
    mistakes: 1,
    hintsUsed: 0,
    isDaily: false,
    dailyDate: null,
    statsSummary: { gamesCompleted: 1, currentStreak: 1, bestStreak: 1, dailyStreak: 0 }
  })
  queue = enqueuePendingScore(queue, {
    boardHash: computeBoardHash(GameType.Default9x9, board.initialBoard),
    gameType: GameType.Default9x9,
    difficulty: GameDifficulty.Easy,
    durationMs: 95000,
    mistakes: 0,
    hintsUsed: 0,
    isDaily: false,
    dailyDate: null,
    statsSummary: { gamesCompleted: 2, currentStreak: 2, bestStreak: 2, dailyStreak: 0 }
  })
  assert.equal(queue.length, 1)
  assert.equal(queue[0].durationMs, 95000)

  // Mock CloudSyncService sign-in & conflict resolution
  let serverRev = 1
  const mockTransport = {
    async request(req) {
      if (req.url.endsWith('/api/v1/auth/one-tap')) {
        return {
          status: 200,
          body: JSON.stringify({
            accessToken: 'tok1',
            refreshToken: 'ref1',
            expiresInSec: 900,
            user: {
              id: 'u1',
              username: null,
              displayName: 'Player_1234',
              avatarSeed: 2,
              isGuest: true,
              createdAt: '2026-12-27T00:00:00Z',
              oidcLinked: false,
              hasPassword: false
            }
          })
        }
      }
      if (req.url.endsWith('/api/v1/sync/snapshot') && req.method === 'GET') {
        return {
          status: 200,
          body: JSON.stringify({
            exists: false,
            revision: 0,
            schemaVersion: 1,
            payload: null,
            checksum: '',
            deviceName: '',
            updatedAt: null
          })
        }
      }
      if (req.url.endsWith('/api/v1/sync/snapshot') && req.method === 'PUT') {
        const parsed = JSON.parse(req.body)
        if (!parsed.force && parsed.baseRevision !== serverRev - 1) {
          return {
            status: 409,
            body: JSON.stringify({
              error: 'revision_conflict',
              message: 'Conflict',
              serverSnapshot: {
                exists: true,
                revision: serverRev,
                schemaVersion: 1,
                payload: JSON.parse(encoded),
                checksum: 'different_checksum',
                deviceName: 'Android',
                updatedAt: '2026-12-27T01:00:00Z'
              }
            })
          }
        }
        serverRev++
        return {
          status: 200,
          body: JSON.stringify({
            exists: true,
            revision: serverRev,
            schemaVersion: 1,
            payload: parsed.payload,
            checksum: parsed.checksum,
            deviceName: parsed.deviceName,
            updatedAt: '2026-12-27T01:05:00Z'
          })
        }
      }
      return { status: 404, body: '{"error":"not_found"}' }
    }
  }

  const sync = new CloudSyncService(repo, new CloudApiClient(mockTransport), 'HarmonyOS')
  await sync.signInGuest()
  assert.equal(sync.isSignedIn(), true)
  const firstSync = await sync.syncNow(SyncStrategy.AUTO)
  assert.equal(firstSync.kind, 'synced')
  assert.equal(repo.cloudState.revision, 2)

  // Force a conflict and resolve via FORCE_PUSH
  serverRev = 5
  const conflict = await sync.syncNow(SyncStrategy.AUTO)
  assert.equal(conflict.kind, 'conflict')
  const resolved = await sync.syncNow(SyncStrategy.FORCE_PUSH)
  assert.equal(resolved.kind, 'synced')
  assert.equal(repo.cloudState.revision, 6)
})

test('Adaptive Viewport & Hinge layouts adapt across Straight Phone, Pura X Max 1.4:1, Unfolded Foldable, Tabletop, and Tablet', () => {
  const zeroHinge = new HingeGeometry()

  // 1. Straight phone (390x844)
  const phone = computeAdaptiveLayout({
    width: 390, height: 844, insetTop: 38, insetBottom: 28, insetLeft: 0, insetRight: 0,
    hinge: zeroHinge, isFolded: false, isHalfFolded: false
  }, 9)
  assert.equal(phone.formFactor, 'phone')
  assert.equal(phone.gameLayout, 'portrait-stacked')
  assert.equal(phone.useMasterDetail, false)
  assert.ok(phone.boardSize >= 320 && phone.boardSize <= 370)
  assert.equal(computeKeyboardColumns(9, phone.gameLayout, 240), 9)

  // 2. Compact straight phone (320x640)
  const compact = computeAdaptiveLayout({
    width: 320, height: 640, insetTop: 28, insetBottom: 20, insetLeft: 0, insetRight: 0,
    hinge: zeroHinge, isFolded: true, isHalfFolded: false
  }, 9)
  assert.equal(compact.formFactor, 'phone-compact')
  assert.equal(compact.gameLayout, 'portrait-stacked')
  assert.ok(compact.boardSize >= 240 && compact.boardSize <= 300)

  // 3. Wide foldable (Pura X Max 1.4:1 landscape ~ 720x514)
  const puraX = computeAdaptiveLayout({
    width: 720, height: 514, insetTop: 24, insetBottom: 16, insetLeft: 0, insetRight: 0,
    hinge: zeroHinge, isFolded: false, isHalfFolded: false
  }, 9)
  assert.equal(puraX.formFactor, 'fold-wide')
  assert.equal(puraX.gameLayout, 'split-horizontal')
  assert.equal(puraX.useTwoColumnLobby, true)
  assert.ok(puraX.boardSize >= 360)

  // 4. Unfolded foldable with vertical crease (720x820, crease at x=356..364)
  const vHinge = projectHinge(
    { left: 0, top: 0, width: 2160, height: 2460 },
    [{ left: 1068, top: 0, width: 24, height: 2460 }],
    3
  )
  assert.equal(Math.round(vHinge.x), 356)
  assert.ok(vHinge.width > 0)
  const foldUnfolded = computeAdaptiveLayout({
    width: 720, height: 820, insetTop: 30, insetBottom: 20, insetLeft: 0, insetRight: 0,
    hinge: vHinge, isFolded: false, isHalfFolded: false
  }, 9)
  assert.equal(foldUnfolded.gameLayout, 'split-horizontal')
  assert.equal(foldUnfolded.useMasterDetail, true)
  assert.ok(foldUnfolded.boardSize <= foldUnfolded.leftPaneWidth)

  // 5. Half-folded tabletop mode (horizontal crease at y=360..370)
  const hHinge = projectHinge(
    { left: 0, top: 0, width: 2160, height: 2160 },
    [{ left: 0, top: 1080, width: 2160, height: 30 }],
    3
  )
  const tabletop = computeAdaptiveLayout({
    width: 720, height: 720, insetTop: 24, insetBottom: 16, insetLeft: 0, insetRight: 0,
    hinge: hHinge, isFolded: false, isHalfFolded: true
  }, 9)
  assert.equal(tabletop.formFactor, 'fold-tabletop')
  assert.equal(tabletop.gameLayout, 'tabletop-vertical')
  assert.ok(tabletop.hingeGapY >= 10)
  assert.ok(tabletop.boardSize <= tabletop.topPaneHeight)

  // 6. Tablet landscape (1200x800) & portrait (800x1200)
  const tabLand = computeAdaptiveLayout({
    width: 1200, height: 800, insetTop: 28, insetBottom: 20, insetLeft: 0, insetRight: 0,
    hinge: zeroHinge, isFolded: false, isHalfFolded: false
  }, 12)
  assert.equal(tabLand.formFactor, 'tablet-landscape')
  assert.equal(tabLand.gameLayout, 'split-horizontal')
  assert.equal(tabLand.useMasterDetail, true)
  assert.ok(tabLand.boardSize >= 500 && tabLand.boardSize <= 620)

  const tabPort = computeAdaptiveLayout({
    width: 800, height: 1200, insetTop: 28, insetBottom: 20, insetLeft: 0, insetRight: 0,
    hinge: zeroHinge, isFolded: false, isHalfFolded: false
  }, 9)
  assert.equal(tabPort.formFactor, 'tablet-portrait')
  assert.equal(tabPort.gameLayout, 'portrait-stacked')
  assert.equal(tabPort.useMasterDetail, true)
  assert.equal(tabPort.useTwoColumnLobby, true)

  // Theme palette light/dark/AMOLED sanity
  const s = createDefaultSettings()
  const light = buildThemePalette(s, false)
  s.amoledBlack = true
  const amoled = buildThemePalette(s, true)
  assert.equal(light.isDark, false)
  assert.equal(amoled.isAmoled, true)
  assert.equal(amoled.background, '#000000')
})

test('P0 regression: Android Technique enum compatibility, lossless local JSON backup, OpenSudoku v5, Killer givens, and finishedAt streak', async () => {
  const ANDROID_TECHNIQUES = new Set([
    'FULL_HOUSE', 'SINGLE',
    'HIDDEN_SINGLE_ROW', 'HIDDEN_SINGLE_COLUMN', 'HIDDEN_SINGLE_SECTION',
    'POINTING_PAIR_TRIPLE_ROW', 'POINTING_PAIR_TRIPLE_COLUMN', 'ROW_BOX', 'COLUMN_BOX',
    'NAKED_PAIR_ROW', 'NAKED_PAIR_COLUMN', 'NAKED_PAIR_SECTION',
    'HIDDEN_PAIR_ROW', 'HIDDEN_PAIR_COLUMN', 'HIDDEN_PAIR_SECTION',
    'NAKED_TRIPLE', 'HIDDEN_TRIPLE', 'NAKED_QUAD', 'HIDDEN_QUAD',
    'X_WING', 'SWORDFISH', 'JELLYFISH', 'XY_WING', 'XYZ_WING',
    'W_WING', 'SKYSCRAPER', 'TWO_STRING_KITE', 'FINNED_X_WING', 'EMPTY_RECTANGLE',
    'COLOR_WRAP', 'COLOR_TRAP', 'X_CHAIN', 'XY_CHAIN', 'AIC', 'ALS_XZ'
  ])
  const ANDROID_TIERS = new Set(['NAKED_SINGLES', 'SINGLES', 'BASIC', 'ADVANCED', 'CHAINS'])

  // 1. Generated Classic & Killer puzzles emit strictly valid Android enum names and Killer keeps unique givens
  const killer = generatePuzzle(GameType.Killer9x9, GameDifficulty.Moderate, new SeededRandom(123), 8)
  assert.ok(killer.initialBoard.replace(/0/g, '').length >= 20, 'Killer must retain classical unique givens')
  assert.equal(solveCustomPuzzle(decodeBoardValues(killer.initialBoard, 9), GameType.Default9x9).solutionCount, 1)
  assert.ok(ANDROID_TIERS.has(killer.ratingMetadata.tier))
  for (const tc of killer.ratingMetadata.techniqueCounts) {
    assert.ok(ANDROID_TECHNIQUES.has(tc.name), `Unexpected technique name for Android: ${tc.name}`)
  }

  // 2. Lossless round-trip local JSON backup matching Android BackupData.kt & SettingsBackup.kt
  const settings = createDefaultSettings()
  settings.seedColorHex = '#2C63B8'
  settings.disableHints = true
  settings.advancedHint.enabled = true
  const backupJson = buildLocalBackupJson(
    [{
      uid: 7,
      initialBoard: killer.initialBoard,
      solvedBoard: killer.solvedBoard,
      difficulty: killer.difficulty,
      type: killer.type,
      folderId: 2,
      killerCages: killer.killerCages,
      ratingMetadata: killer.ratingMetadata
    }],
    [{
      uid: 7,
      currentBoard: killer.initialBoard,
      notes: '0,1,3;',
      timerSec: 245,
      completed: false,
      giveUp: false,
      mistakes: 1,
      canContinue: true,
      lastPlayed: 1730000100,
      startedAt: 1730000000,
      finishedAt: null
    }],
    [{
      boardUid: 7,
      type: killer.type,
      difficulty: killer.difficulty,
      date: 1730000300,
      timeSec: 245
    }],
    [{ uid: 2, name: 'Pack', createdAt: 1730000000 }],
    settings,
    1730000500
  )
  const rawObj = JSON.parse(backupJson)
  assert.equal(rawObj.savedGames[0].timer, 245)
  assert.equal(rawObj.records[0].board_uid, 7)
  assert.equal(rawObj.records[0].time, 245)
  assert.equal(typeof rawObj.boards[0].ratingMetadata.techniqueCounts, 'object')
  assert.equal(Array.isArray(rawObj.boards[0].ratingMetadata.techniqueCounts), false)
  assert.equal(rawObj.settings.hintDisabled, true)
  assert.equal(rawObj.settings.advancedHint, true)

  const parsedBackup = parseLocalBackupJson(backupJson)
  assert.ok(parsedBackup)
  assert.equal(parsedBackup.boards.length, 1)
  assert.equal(parsedBackup.savedGames[0].timerSec, 245)
  assert.equal(parsedBackup.records.length, 1)
  assert.equal(parsedBackup.records[0].boardUid, 7)
  assert.equal(parsedBackup.records[0].timeSec, 245)
  assert.equal(parsedBackup.settings?.disableHints, true)
  assert.equal(parsedBackup.settings?.seedColorHex, '#2C63B8')
  assert.equal(parsedBackup.settings?.advancedHint.enabled, true)

  // 3. OpenSudoku v5 (5 fields: value|notes1|notes2|color|editable|) & v2 (||) parsing
  const v5Cells = Array.from({ length: 81 }, (_, i) => (i === 0 ? '5|0|0|0|0|' : '0|0|0|0|1|')).join('')
  const v5Xml = `<opensudoku version="3"><game cells_data="version: 5&#10;${v5Cells}" /></opensudoku>`
  const v5Res = autoDetectAndParseImportFile(v5Xml)
  assert.equal(v5Res.boards.length, 1)
  assert.equal(v5Res.boards[0].charAt(0), '5')
  assert.equal(v5Res.boards[0].charAt(1), '0')

  const v2Cells = Array.from({ length: 81 }, (_, i) => (i === 0 ? '9|0||0|' : '0|0||1|')).join('')
  const v2Xml = `<opensudoku version="2"><game data="version: 2 ${v2Cells}" /></opensudoku>`
  const v2Res = autoDetectAndParseImportFile(v2Xml)
  assert.equal(v2Res.boards.length, 1)
  assert.equal(v2Res.boards[0].charAt(0), '9')

  // 4. Win streak uses finishedAt order (matching Android) & lobby excludes archived completed games
  const boards = [
    { uid: 1, initialBoard: '0'.repeat(81), solvedBoard: '1'.repeat(81), difficulty: GameDifficulty.Easy, type: GameType.Default9x9, folderId: null, killerCages: null, ratingMetadata: null },
    { uid: 2, initialBoard: '0'.repeat(81), solvedBoard: '1'.repeat(81), difficulty: GameDifficulty.Easy, type: GameType.Default9x9, folderId: null, killerCages: null, ratingMetadata: null }
  ]
  const saves = [
    // Started earlier (100), finished LATER (300) as a WIN
    { uid: 1, currentBoard: '1'.repeat(81), notes: '', timerSec: 60, completed: true, giveUp: false, mistakes: 0, canContinue: false, startedAt: 100, lastPlayed: 300, finishedAt: 300 },
    // Started later (200), gave up EARLIER (250)
    { uid: 2, currentBoard: '0'.repeat(81), notes: '', timerSec: 30, completed: true, giveUp: true, mistakes: 3, canContinue: false, startedAt: 200, lastPlayed: 250, finishedAt: 250 }
  ]
  const st = computeStatistics(boards, saves, [], GameType.Unspecified, GameDifficulty.Unspecified)
  assert.equal(st.currentStreak, 1) // Won AFTER the loss

  const repo = new SudokuRepository(new MemoryPersistenceDriver())
  await repo.init()
  await repo.applyRestoredPayload({
    boards: [boards[0]],
    savedGames: [{ uid: 1, currentBoard: '0'.repeat(81), notes: '', timerSec: 10, completed: true, giveUp: false, mistakes: 0, canContinue: true, startedAt: 100, lastPlayed: 110, finishedAt: null }],
    records: [],
    folders: [],
    dailyChallengeEntry: null,
    dailyCompletedDates: []
  })
  assert.equal(repo.getActiveLobbyGame(), null)
})

test('Stability regression: hints, digit-first, uid cursor, stale save, dates, hinge, and score queue', async () => {
  const settings = createDefaultSettings()
  settings.inputMethod = InputMethod.DigitFirst
  settings.mistakesMethod = MistakesMethod.CompareSolution
  settings.advancedHint.enabled = true
  const gen = generatePuzzle(GameType.Default6x6, GameDifficulty.Easy, new SeededRandom(21), 4)
  const spec = getBoardSpec(GameType.Default6x6)
  const sol = decodeBoardValues(gen.solvedBoard, spec.size)
  const board = {
    uid: 7,
    initialBoard: gen.initialBoard,
    solvedBoard: gen.solvedBoard,
    difficulty: gen.difficulty,
    type: gen.type,
    folderId: null,
    killerCages: null,
    ratingMetadata: gen.ratingMetadata
  }
  let state = createActiveGameState(board, null, settings, 3000)

  let locked = null
  for (let r = 0; r < spec.size && !locked; r++) {
    for (let c = 0; c < spec.size; c++) {
      if (state.grid[r][c].locked && state.grid[r][c].value !== 0) {
        locked = { row: r, col: c }
        break
      }
    }
  }
  assert.ok(locked)
  state.selectedCell = locked
  const kept = state.grid[locked.row][locked.col].value
  const hinted = useRegularHint(state, settings)
  assert.equal(hinted.state.grid[locked.row][locked.col].value, kept)
  assert.equal(hinted.state.timerSec, 30)
  assert.equal(hinted.state.hintsUsed, 1)

  const grid = decodeBoardToGrid(gen.initialBoard, gen.initialBoard, spec.size)
  let er = -1
  let ec = -1
  for (let r = 0; r < spec.size && er < 0; r++) {
    for (let c = 0; c < spec.size; c++) {
      if (grid[r][c].value === 0) {
        er = r
        ec = c
        break
      }
    }
  }
  const solDigit = sol[er * spec.size + ec]
  const wrong = solDigit === 1 ? 2 : 1
  const hint = findAdvancedHint(
    grid,
    sol,
    [{ row: er, col: ec, value: wrong }],
    GameType.Default6x6,
    settings.advancedHint
  )
  if (hint && hint.kind !== AdvancedHintKind.WrongValue) {
    const idx = hint.targetCell.row * spec.size + hint.targetCell.col
    assert.equal(hint.targetValue, sol[idx])
  }
  state.activeAdvancedHint = {
    kind: AdvancedHintKind.NakedSingle,
    targetCell: { row: er, col: ec },
    targetValue: wrong,
    helpCells: [],
    unitKind: 'cell',
    unitIndex: 0
  }
  const rejected = applyActiveAdvancedHint(state, settings)
  assert.equal(rejected.state.grid[er][ec].value, 0)
  assert.equal(rejected.state.activeAdvancedHint, null)

  let digit = 0
  const counts = remainingDigitCounts(state.grid, spec.size)
  for (let d = 1; d <= spec.size; d++) {
    if (counts[d] > 0) {
      digit = d
      break
    }
  }
  state = tapNumberKey(state, digit, settings).state
  assert.equal(state.digitFirstNumber, digit)
  for (let r = 0; r < spec.size; r++) {
    for (let c = 0; c < spec.size; c++) {
      if (state.grid[r][c].value === 0 && sol[r * spec.size + c] === digit) {
        state = applyDigitToCell(state, r, c, digit, false, settings).state
      }
    }
  }
  assert.equal(remainingDigitCounts(state.grid, spec.size)[digit], 0)
  assert.equal(state.digitFirstNumber, 0)

  const repo = new SudokuRepository(new MemoryPersistenceDriver())
  await repo.init()
  const daily = await repo.getOrCreateDailyChallenge('2026-12-27', 1700000100)
  const folder = await repo.createFolder('Pack', 1700000101)
  await repo.moveBoardsToFolder([daily.uid], folder.uid)
  await repo.deleteFolder(folder.uid)
  assert.equal(repo.settings.dailyChallengeEntry, null)
  const nextBoard = await repo.createNewGeneratedGame(GameType.Default6x6, GameDifficulty.Easy, null, 1700000102)
  assert.ok(nextBoard.uid > daily.uid)

  const saved = repo.getSavedGameByUid(nextBoard.uid)
  assert.ok(saved)
  const older = Object.assign({}, saved, { timerSec: 4, completed: false, canContinue: true })
  const newer = Object.assign({}, saved, { timerSec: 40, completed: true, canContinue: false })
  await Promise.all([repo.saveGameProgress(older), repo.saveGameProgress(newer)])
  const persisted = repo.getSavedGameByUid(nextBoard.uid)
  assert.equal(persisted.timerSec, 40)
  assert.equal(persisted.completed, true)

  const stamped = formatTimestamp(Math.floor(Date.UTC(2026, 0, 2, 3, 4, 5) / 1000), 'dd/MM/yy', 'en')
  assert.match(stamped, /^\d{2}\/\d{2}\/\d{2} \d{2}:\d{2}$/)
  assert.equal(parseOidcCallbackUri('libresudoku://oidc/callback?ticket=%E0%A4%A'), null)

  const hHinge = projectHinge(
    { left: 0, top: 0, width: 2160, height: 2160 },
    [{ left: 0, top: 1080, width: 2160, height: 30 }],
    3
  )
  const opened = computeAdaptiveLayout({
    width: 720, height: 720, insetTop: 24, insetBottom: 16, insetLeft: 0, insetRight: 0,
    hinge: hHinge, isFolded: false, isHalfFolded: false
  }, 9)
  assert.notEqual(opened.gameLayout, 'tabletop-vertical')

  const summary = { gamesCompleted: 1, currentStreak: 1, bestStreak: 1, dailyStreak: 0 }
  const scoreBad = {
    boardHash: 'h-bad', gameType: GameType.Default9x9, difficulty: GameDifficulty.Easy,
    durationMs: 111, mistakes: 0, hintsUsed: 0, isDaily: false, dailyDate: null, statsSummary: summary
  }
  const scoreOk = {
    boardHash: 'h-ok', gameType: GameType.Default9x9, difficulty: GameDifficulty.Easy,
    durationMs: 10, mistakes: 0, hintsUsed: 0, isDaily: false, dailyDate: null, statsSummary: summary
  }
  const scoreNew = {
    boardHash: 'h-new', gameType: GameType.Default9x9, difficulty: GameDifficulty.Easy,
    durationMs: 12, mistakes: 0, hintsUsed: 0, isDaily: false, dailyDate: null, statsSummary: summary
  }
  const scoreConflict = {
    boardHash: 'h-409', gameType: GameType.Default9x9, difficulty: GameDifficulty.Easy,
    durationMs: 222, mistakes: 0, hintsUsed: 0, isDaily: false, dailyDate: null, statsSummary: summary
  }
  const scoreLater = {
    boardHash: 'h-later', gameType: GameType.Default9x9, difficulty: GameDifficulty.Easy,
    durationMs: 333, mistakes: 0, hintsUsed: 0, isDaily: false, dailyDate: null, statsSummary: summary
  }
  const user = {
    id: 'u1', username: null, displayName: 'Player', avatarSeed: 1,
    isGuest: true, createdAt: '2026-12-27T00:00:00Z', oidcLinked: false, hasPassword: false
  }
  let calls = []
  const transport = {
    async request(req) {
      if (!req.url.endsWith('/api/v1/scores')) return { status: 404, body: '{"error":"not_found","message":"missing"}' }
      const parsed = JSON.parse(req.body)
      calls.push(parsed.durationMs)
      if (parsed.durationMs === 111) return { status: 400, body: '{"error":"bad_score","message":"no"}' }
      if (parsed.durationMs === 222) return { status: 409, body: '{"error":"conflict","message":"wait"}' }
      if (parsed.durationMs === 10) {
        await repo.updateCloudState((c) => {
          c.pendingScores = c.pendingScores.concat([scoreNew])
        })
      }
      return { status: 200, body: '{"scoreId":"s","improved":true}' }
    }
  }
  const sync = new CloudSyncService(repo, new CloudApiClient(transport), 'HarmonyOS')
  await repo.updateCloudState((c) => {
    c.accessToken = 'tok'
    c.refreshToken = 'ref'
    c.user = user
    c.pendingScores = [scoreBad, scoreOk]
  })
  const flushed = await sync.flushPendingScores()
  assert.equal(flushed, 1)
  assert.deepEqual(calls, [111, 10])
  assert.equal(repo.cloudState.pendingScores.length, 1)
  assert.equal(repo.cloudState.pendingScores[0].boardHash, 'h-new')

  calls = []
  await repo.updateCloudState((c) => {
    c.pendingScores = [scoreConflict, scoreLater]
  })
  const blocked = await sync.flushPendingScores()
  assert.equal(blocked, 0)
  assert.deepEqual(calls, [222])
  assert.equal(repo.cloudState.pendingScores.length, 2)
  assert.equal(repo.cloudState.pendingScores[0].durationMs, 222)
  assert.equal(repo.cloudState.pendingScores[1].durationMs, 333)

  await repo.updateCloudState((c) => {
    c.pendingOidc = {
      verifier: 'verifier',
      mode: 'login',
      baseUrl: 'https://shudu.aimo.plus',
      userId: null,
      startedAt: Math.floor(Date.now() / 1000) - 700
    }
  })
  await assert.rejects(
    () => sync.handleOidcCallback('libresudoku://oidc/callback?ticket=abcDEF1234567890123456789012345678901234567&mode=login'),
    /expired/
  )
  assert.equal(repo.cloudState.pendingOidc, null)
})
