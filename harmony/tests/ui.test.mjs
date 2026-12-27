import test from 'node:test'
import assert from 'node:assert/strict'
import {
  HEADER_HEIGHT, HUD_HEIGHT, KEY_ROW_GAP, RAIL_WIDTH, TOOL_GAP,
  HingeGeometry, computeAdaptiveLayout, projectHinge
} from '../entry/src/main/ets/core/Viewport.ts'
import {
  GameDifficulty, InputMethod, PaletteStyle, PLAYABLE_DIFFICULTIES, PLAYABLE_GAME_TYPES, createDefaultSettings, getBoardSpec
} from '../entry/src/main/ets/core/Types.ts'
import {
  createActiveGameState, redoMove, tapBoardCell, tapNumberKey, toSavedGame, undoMove
} from '../entry/src/main/ets/core/GameEngine.ts'
import { MemoryPersistenceDriver, SudokuRepository } from '../entry/src/main/ets/data/Repository.ts'
import { AVATAR_PALETTE, AVATAR_TEXT, SEED_COLOR_PRESETS, buildThemePalette } from '../entry/src/main/ets/theme/Palette.ts'
import { clearBackHandler, consumeBack, setBackHandler } from '../entry/src/main/ets/ui/BackHandler.ts'
import { puzzleSample } from '../entry/src/main/ets/ui/PuzzleSample.ts'

function viewport(width, height, overrides = {}) {
  return {
    width, height, insetLeft: 0, insetRight: 0, insetTop: 0, insetBottom: 0,
    hinge: new HingeGeometry(), isHalfFolded: false, isFolded: false, ...overrides
  }
}

test('Navigation and two-pane breakpoints use the safe window, including the rail', () => {
  const home = (width, height = 800) => computeAdaptiveLayout(viewport(width, height), 9, true)
  assert.equal(home(599).useMasterDetail, false)
  assert.equal(home(600).useTwoColumnLobby, true)
  assert.equal(home(839).useSideTabs, false)
  assert.equal(home(840).useSideTabs, true)
  assert.equal(home(840, 350).useSideTabs, false)
  assert.equal(home(840).contentMaxWidth, 840 - RAIL_WIDTH)
  assert.equal(computeAdaptiveLayout(viewport(840, 800)).useSideTabs, false)
  const narrow = viewport(868, 800, { insetLeft: 15, insetRight: 14 })
  assert.equal(computeAdaptiveLayout(narrow, 9, true).useSideTabs, false)
  for (const width of [600, 720, 839, 840, 1024, 1440]) {
    const p = home(width)
    assert.equal(p.masterWidth + p.paneGap + p.detailWidth + 2 * p.pagePaddingH, p.contentMaxWidth)
    assert.ok(p.contentMaxWidth + (p.useSideTabs ? RAIL_WIDTH : 0) <= width)
  }
})

function checkGame(p, width, size) {
  const id = `${width} × ${p.topPaneHeight} / ${size} / ${p.gameLayout}`
  assert.ok(p.boardSize >= 140 && p.boardSize <= p.leftPaneWidth, id)
  assert.equal(p.leftPaneWidth + p.rightPaneWidth + p.hingeGapX + 2 * p.pagePaddingH, width, id)
  assert.ok((p.controlsWidth + 4) / p.keyboardColumns - 4 >= 40, id)
  assert.ok((p.controlsWidth + 4) / 5 - 4 >= 40, id)
  assert.ok(p.toolbarHeight >= 40 && p.keycapHeight >= 40, id)
  const rows = Math.ceil(size / p.keyboardColumns)
  const controls = p.toolbarHeight + TOOL_GAP + p.keycapHeight * rows + (rows - 1) * KEY_ROW_GAP
  assert.equal(p.controlsHeight, controls, id)
  const panel = HUD_HEIGHT + p.modeHeight + controls + 16
  if (p.gameLayout === 'portrait-stacked') {
    assert.ok(p.boardSize + HEADER_HEIGHT + panel <= p.gamePaneHeight, id)
    assert.ok(p.controlsWidth >= p.boardSize, id)
  } else {
    assert.ok(p.boardSize + HEADER_HEIGHT + 8 <= p.gamePaneHeight, id)
    assert.ok(panel <= (p.bottomPaneHeight || p.gamePaneHeight), id)
  }
}

test('All board sizes keep keys reachable in compact, rotated and large windows', () => {
  for (const w of [280, 320, 349, 350, 360, 390, 414, 424, 479, 480, 540, 599, 600, 720, 800, 840, 1024, 1200, 1440]) {
    for (const h of [220, 264, 300, 360, 480, 568, 640, 720, 760, 820, 1100]) {
      const metrics = viewport(w + 8, h + 52, { insetLeft: 8, insetTop: 36, insetBottom: 16 })
      for (const size of [6, 9, 12]) {
        const p = computeAdaptiveLayout(metrics, size)
        checkGame(p, w, size)
        const minHeight = p.gameLayout === 'portrait-stacked' ? 480 : 264
        assert.equal(p.gamePaneHeight > h, h < minHeight)
      }
    }
  }
  assert.equal(computeAdaptiveLayout(viewport(390, 780)).keyboardColumns, 5)
  assert.equal(computeAdaptiveLayout(viewport(424, 780)).keyboardColumns, 9)
})

test('An off-centre physical crease separates both panes even with a window offset', () => {
  const hinge = projectHinge(
    { left: 32, top: 60, width: 1800, height: 1500 },
    [{ left: 847, top: 0, width: 24, height: 1600 }], 2
  )
  const metrics = viewport(914, 790, { hinge, insetLeft: 14, insetTop: 24, insetBottom: 16 })
  const lobby = computeAdaptiveLayout(metrics, 12, true)
  assert.equal(lobby.useSideTabs, false)
  assert.ok(lobby.pagePaddingH + lobby.masterWidth <= hinge.x - 8)
  assert.ok(lobby.pagePaddingH + lobby.masterWidth + lobby.paneGap >= hinge.x + hinge.width + 8)
  const game = computeAdaptiveLayout(metrics, 12)
  assert.equal(game.gameLayout, 'split-horizontal')
  assert.equal(game.leftPaneWidth, lobby.masterWidth)
  assert.equal(game.rightPaneWidth, lobby.detailWidth)
  checkGame(game, 900, 12)
  assert.equal(computeAdaptiveLayout({ ...metrics, isFolded: true }, 12, true).useSideTabs, true)
})

test('Tabletop avoids both edges of a fractional horizontal crease, and unfolding restores the layout', () => {
  const hinge = { x: 0, width: 0, y: 320.5, height: 12.75 }
  for (const width of [280, 320, 720, 1024]) {
    for (const size of [6, 9, 12]) {
      const metrics = viewport(width, 720, { hinge, isHalfFolded: true })
      const p = computeAdaptiveLayout(metrics, size)
      assert.equal(p.gameLayout, 'tabletop-vertical')
      assert.ok(p.topPaneHeight <= hinge.y)
      assert.ok(720 - p.bottomPaneHeight >= hinge.y + hinge.height)
      assert.equal(p.topPaneHeight + p.hingeGapY + p.bottomPaneHeight, 720)
      checkGame(p, width, size)
      assert.notEqual(computeAdaptiveLayout({ ...metrics, isHalfFolded: false }, size).gameLayout, p.gameLayout)
    }
  }
})

test('Lobby samples have symmetric clues, valid rows, columns, boxes and complete killer cages', () => {
  for (const type of PLAYABLE_GAME_TYPES) {
    const { size, sectionWidth, sectionHeight, isKiller } = getBoardSpec(type)
    let previous = size * size
    for (const difficulty of PLAYABLE_DIFFICULTIES) {
      const { grid, cages } = puzzleSample(type, difficulty)
      assert.deepEqual(puzzleSample(type, difficulty), { grid, cages })
      const given = grid.flat().filter(cell => cell.locked)
      assert.ok(given.length > 0 && given.length < previous)
      previous = given.length
      const seen = new Set()
      for (const { row, col, value } of given) {
        assert.ok(grid[size - 1 - row][size - 1 - col].locked)
        const box = Math.floor(row / sectionHeight) * sectionHeight + Math.floor(col / sectionWidth)
        for (const unit of ['r' + row, 'c' + col, 'b' + box]) {
          const id = unit + '/' + value
          assert.ok(!seen.has(id))
          seen.add(id)
        }
      }
      const covered = cages.flatMap(cage => cage.cells.map(cell => cell.row * size + cell.col))
      const count = isKiller ? size * size : 0
      assert.deepEqual(covered.sort((a, b) => a - b), Array.from({ length: count }, (_, i) => i))
      assert.equal(cages.reduce((sum, cage) => sum + cage.sum, 0), count * (size + 1) / 2)
    }
  }
})

function luminance(hex) {
  const [r, g, b] = hex.slice(1).match(/../g).map(pair => {
    const c = parseInt(pair, 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return r * 0.2126 + g * 0.7152 + b * 0.0722
}

test('Text on actions, surfaces and daily challenges stays legible across themes', () => {
  for (const fill of AVATAR_PALETTE) {
    assert.ok((luminance(AVATAR_TEXT) + 0.05) / (luminance(fill) + 0.05) >= 4.5, fill)
  }
  const seeds = SEED_COLOR_PRESETS.map(c => c.hex).concat(['#FFFFFF', '#000000', '#FFFF00', '#00FFFF'])
  const styles = Object.values(PaletteStyle).filter(style => typeof style === 'number')
  for (const seedColorHex of seeds) {
    for (const paletteStyle of styles) {
      for (const mode of ['light', 'dark', 'oled']) {
        const settings = { ...createDefaultSettings(), seedColorHex, paletteStyle, amoledBlack: mode === 'oled' }
        const p = buildThemePalette(settings, mode !== 'light')
        if (settings.amoledBlack) assert.equal(p.background, '#000000')
        for (const [text, fill] of [
          [p.onPrimary, p.primary], [p.onPrimary, p.secondary], [p.onError, p.error],
          [p.onSurface, p.surfaceCard], [p.onSurfaceMuted, p.background],
          ['#FFFFFF', p.bannerStart], ['#FFFFFF', p.bannerEnd]
        ]) {
          const [a, b] = [luminance(text), luminance(fill)].sort((x, y) => x - y)
          assert.ok((b + 0.05) / (a + 0.05) >= 4.5, `${mode} ${text} on ${fill}`)
        }
      }
    }
  }
})

test('Back handles local overlays before phone details and removes unmounted handlers', () => {
  let overlay = true
  let detail = true
  setBackHandler('history', overlayOnly => {
    if (overlay) overlay = false
    else if (detail && !overlayOnly) detail = false
    else return false
    return true
  })
  try {
    assert.equal(consumeBack('game'), false)
    assert.equal(consumeBack('history', true), true)
    assert.equal(consumeBack('history', true), false)
    assert.equal(consumeBack('history'), true)
    assert.equal(consumeBack('history'), false)
  } finally {
    clearBackHandler('history')
  }
  assert.equal(consumeBack('history'), false)
})

test('Both input methods preserve entries, notes and time through history and resume', async () => {
  for (const type of PLAYABLE_GAME_TYPES) {
    const storage = new MemoryPersistenceDriver()
    const repo = new SudokuRepository(storage)
    await repo.init()
    const board = await repo.createNewGeneratedGame(type, GameDifficulty.Easy, null)
    const { size } = getBoardSpec(type)
    for (const inputMethod of [InputMethod.DigitFirst, InputMethod.CellFirst]) {
      const settings = { ...repo.settings, inputMethod }
      const start = createActiveGameState(board, null, settings)
      const [cell, other] = start.grid.flat().filter(c => !c.locked)
      const digit = start.solvedValues[cell.row * size + cell.col]
      const candidate = start.solvedValues[other.row * size + other.col]
      function enter(state, at, value) {
        if (inputMethod === InputMethod.DigitFirst) {
          const chosen = state.digitFirstNumber === value ? state : tapNumberKey(state, value, settings).state
          return tapBoardCell(chosen, at.row, at.col, settings).state
        }
        const chosen = tapBoardCell(state, at.row, at.col, settings).state
        return tapNumberKey(chosen, value, settings).state
      }
      const placed = enter(start, cell, digit)
      assert.equal(placed.grid[cell.row][cell.col].value, digit)
      const noted = enter({ ...placed, notesMode: true }, other, candidate)
      assert.equal(noted.notes.length, 1)
      const undone = undoMove(noted, settings).state
      assert.equal(undone.notes.length, 0)
      const redone = redoMove(undone, settings).state
      assert.deepEqual(redone.notes, noted.notes)
      redone.timerSec = 121
      await repo.saveGameProgress(toSavedGame(redone))
      const restored = new SudokuRepository(storage)
      await restored.init()
      const current = restored.getActiveLobbyGame()
      assert.equal(current.board.uid, board.uid)
      assert.equal(restored.getAllHistoryGames().length, 1)
      const resumed = createActiveGameState(current.board, current.savedGame, settings)
      assert.equal(resumed.timerSec, 121)
      assert.equal(resumed.grid[cell.row][cell.col].value, digit)
      assert.deepEqual(resumed.notes, noted.notes)
      assert.deepEqual(resumed.cages, start.cages)
    }
  }
})
