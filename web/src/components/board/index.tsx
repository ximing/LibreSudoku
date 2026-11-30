import { observer } from '@rabjs/react'
import { markedErrors, type MistakeHighlight, type PlayState } from '../../engine/game.ts'
import { boxId, digitLabel, geometryOf } from '../../engine/types.ts'
import { useI18n } from '../../i18n/use-i18n.ts'
import './styles.css'

export const Board = observer(function Board({ game, highlightSame, mistakeHighlight, onSelect }: {
  game: PlayState
  highlightSame: boolean
  mistakeHighlight: MistakeHighlight
  onSelect: (index: number) => void
}) {
  const i18n = useI18n()
  const geometry = geometryOf(game.type)
  const conflicts = markedErrors(game, mistakeHighlight)
  const selected = game.selected
  const selectedValue = selected === null ? 0 : game.values[selected] ?? 0
  const selectedRow = selected === null ? -1 : Math.floor(selected / geometry.size)
  const selectedCol = selected === null ? -1 : selected % geometry.size
  const selectedBox = selected === null ? -1 : boxId(geometry, selectedRow, selectedCol)
  const reveal = game.revealSolution && (game.status === 'won' || game.status === 'gaveUp' || game.status === 'mistakeLimit')

  return (
    <div
      className="board-frame"
      data-size={geometry.size}
      role="grid"
      aria-label={i18n.t('game.boardLabel', { grid: geometry.label })}
      style={{ gridTemplateColumns: `repeat(${geometry.size}, minmax(0, 1fr))` }}
    >
      {game.values.map((value, index) => {
        const row = Math.floor(index / geometry.size)
        const col = index % geometry.size
        const given = game.givens[index] !== 0
        const shown = reveal ? game.solution[index] ?? 0 : value
        const shade = (Math.floor(row / geometry.boxHeight) + Math.floor(col / geometry.boxWidth)) % 2 === 1
        const isSelected = index === selected
        const peer = selected !== null && (row === selectedRow || col === selectedCol || boxId(geometry, row, col) === selectedBox)
        const same = highlightSame && selectedValue !== 0 && value === selectedValue
        const error = !reveal && conflicts[index] === true
        const label = [
          i18n.t('game.row', { row: row + 1 }),
          i18n.t('game.column', { column: col + 1 }),
          given ? i18n.t('game.given') : i18n.t('game.entered'),
          shown === 0 ? i18n.t('game.empty') : digitLabel(shown),
          error ? i18n.t('game.conflict') : '',
        ].filter(Boolean).join(', ')
        return (
          <button
            key={index}
            type="button"
            role="gridcell"
            aria-selected={isSelected}
            aria-label={label}
            className={[
              'cell', shade ? 'shade' : '', isSelected ? 'selected' : '', peer && !isSelected ? 'peer' : '',
              same && !isSelected ? 'same' : '', given ? 'given' : 'entered', error ? 'error' : '',
              col % geometry.boxWidth === geometry.boxWidth - 1 && col !== geometry.size - 1 ? 'box-east' : '',
              row % geometry.boxHeight === geometry.boxHeight - 1 && row !== geometry.size - 1 ? 'box-south' : '',
            ].filter(Boolean).join(' ')}
            onClick={() => onSelect(index)}
          >
            {shown !== 0 ? <span className="digit">{digitLabel(shown)}</span> : <Notes mask={game.notes[index] ?? 0} size={geometry.size} />}
          </button>
        )
      })}
    </div>
  )
})

function Notes({ mask, size }: { mask: number; size: number }) {
  if (mask === 0) return null
  const columns = size === 12 ? 4 : 3
  return (
    <span className="notes" style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }} aria-hidden="true">
      {Array.from({ length: size }, (_, offset) => {
        const digit = offset + 1
        const on = (mask & (1 << digit)) !== 0
        return <span key={digit}>{on ? digitLabel(digit) : ''}</span>
      })}
    </span>
  )
}
