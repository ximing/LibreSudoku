import './styles.css'

export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <span className={compact ? 'brand-mark compact' : 'brand-mark'} aria-hidden="true">
      {[2, 0, 7, 0, 9, 4, 8, 1, 0].map((digit, index) => (
        <span key={index} className={digit ? 'filled' : ''}>{digit || ''}</span>
      ))}
    </span>
  )
}
