import { observer } from '@rabjs/react'
import { useEffect, useRef } from 'react'
import { isTerminal, type PlayState } from '../../engine/game.ts'
import { digitFromKey, geometryOf } from '../../engine/types.ts'
import { useApp } from '../../ui/context.tsx'
import { useI18n } from '../../i18n/use-i18n.ts'
import { playEffect } from '../../ui/sound.ts'
import { GameBoard } from './game-board.tsx'
import { GameControls } from './game-controls.tsx'
import { GameStatus } from './game-status.tsx'
import './styles.css'

export const GameScreen = observer(function GameScreen() {
  const { store, snapshot } = useApp()
  const i18n = useI18n()
  const game = snapshot.games.find((item) => item.id === snapshot.activeGameId) ?? null
  const previous = useRef<PlayState | null>(null)

  useEffect(() => {
    let last = performance.now()
    const timer = window.setInterval(() => {
      const now = performance.now()
      const delta = now - last
      last = now
      if (document.visibilityState !== 'visible') return
      store.advanceTimer(delta)
    }, 250)
    const reset = () => { last = performance.now() }
    document.addEventListener('visibilitychange', reset)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', reset) }
  }, [store])

  useEffect(() => {
    const prior = previous.current
    previous.current = game
    if (!prior || !game || prior.id !== game.id || !snapshot.preferences.sound) return
    if (prior.status !== 'won' && game.status === 'won') playEffect('win', true)
    else if (game.mistakes > prior.mistakes) playEffect('mistake', true)
    else if (game.values.some((value, index) => value !== prior.values[index] && value !== 0)) playEffect('place', true)
    else if (game.values.some((value, index) => value !== prior.values[index])) playEffect('erase', true)
    else if (game.notes.some((mask, index) => mask !== prior.notes[index])) playEffect('note', true)
  }, [game, snapshot.preferences.sound])

  useEffect(() => {
    if (!game) return
    const onKey = (event: KeyboardEvent) => {
      const target = event.target
      if (snapshot.dialog) return
      if (target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return
      const key = event.key
      if (key === 'ArrowUp' || key === 'ArrowDown' || key === 'ArrowLeft' || key === 'ArrowRight') {
        event.preventDefault()
        store.move(key === 'ArrowUp' ? -1 : key === 'ArrowDown' ? 1 : 0, key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0)
        return
      }
      if (key === 'p' || key === 'P') { event.preventDefault(); store.togglePaused(); return }
      if (isTerminal(game.status) || game.status === 'paused') return
      if (key === 'n' || key === 'N') { event.preventDefault(); store.toggleNoteMode(); return }
      if (key === 'Backspace' || key === 'Delete') { event.preventDefault(); store.eraseCell('keyboard'); return }
      if ((event.metaKey || event.ctrlKey) && (key === 'z' || key === 'Z')) {
        event.preventDefault()
        if (event.shiftKey) store.redoMove(); else store.undoMove()
        return
      }
      if ((event.metaKey || event.ctrlKey) && (key === 'y' || key === 'Y')) { event.preventDefault(); store.redoMove(); return }
      const digit = digitFromKey(key)
      if (digit && digit <= geometryOf(game.type).size) { event.preventDefault(); store.inputDigit(digit) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [game, snapshot.dialog, store])

  if (!game) {
    return <section className="empty-play"><h1>{i18n.t('game.noGame')}</h1><button type="button" className="button primary" onClick={() => store.setView('lobby')}>{i18n.t('common.done')}</button></section>
  }

  return (
    <section className="game-layout">
      <GameStatus game={game} />
      <GameBoard game={game} />
      <GameControls game={game} />
    </section>
  )
})
