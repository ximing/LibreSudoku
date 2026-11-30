import type { PlayState } from '../../engine/game.ts'

const SAMPLE = [
  5, 3, 0, 0, 7, 0, 0, 0, 0,
  6, 0, 0, 1, 9, 5, 0, 0, 0,
  0, 9, 8, 0, 0, 0, 0, 6, 0,
  8, 0, 0, 0, 6, 0, 0, 0, 3,
  4, 0, 0, 8, 0, 3, 0, 0, 1,
  7, 0, 0, 0, 2, 0, 0, 0, 6,
  0, 6, 0, 0, 0, 0, 2, 8, 0,
  0, 0, 0, 4, 1, 9, 0, 0, 5,
  0, 0, 0, 0, 8, 0, 0, 7, 9,
]

export function PuzzlePreview({ game }: { game: PlayState | null }) {
  const values = game?.type === 'Default9x9' ? game.values : SAMPLE
  return (
    <div className="puzzle-preview-wrap">
      <div className="puzzle-preview" aria-hidden="true">
        {values.map((value, index) => {
          const row = Math.floor(index / 9)
          const col = index % 9
          return <span key={index} className={`${value ? 'has-value' : ''} ${(row + col) % 7 === 0 ? 'spark' : ''} ${col === 2 || col === 5 ? 'box-right' : ''} ${row === 2 || row === 5 ? 'box-bottom' : ''}`}>{value || ''}</span>
        })}
      </div>
      <span className="preview-spark one" aria-hidden="true">✦</span>
      <span className="preview-spark two" aria-hidden="true">✦</span>
    </div>
  )
}
