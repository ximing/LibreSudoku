let context: AudioContext | null = null
let armed = false

export function armSound(): void {
  armed = true
  const Audio = window.AudioContext
  if (!Audio) return
  context ??= new Audio()
  if (context.state === 'suspended') void context.resume()
}

export function playEffect(kind: 'place' | 'mistake' | 'erase' | 'note' | 'win', enabled: boolean): void {
  if (!enabled || !armed || !context) return
  const oscillator = context.createOscillator()
  const gain = context.createGain()
  const now = context.currentTime
  oscillator.type = kind === 'mistake' ? 'triangle' : 'sine'
  oscillator.frequency.value = kind === 'mistake' ? 196 : kind === 'erase' ? 280 : kind === 'note' ? 360 : kind === 'win' ? 523 : 440
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.exponentialRampToValueAtTime(0.035, now + 0.012)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + (kind === 'win' ? 0.28 : 0.09))
  oscillator.connect(gain)
  gain.connect(context.destination)
  oscillator.start(now)
  oscillator.stop(now + (kind === 'win' ? 0.3 : 0.1))
}
