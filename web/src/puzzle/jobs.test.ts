import { afterEach, describe, expect, it, vi } from 'vitest'
import { generateOffThread } from './jobs.ts'

class FakeWorker {
  static instances: FakeWorker[] = []
  onmessage: ((event: MessageEvent) => void) | null = null
  onerror: (() => void) | null = null
  terminated = false
  messages: Array<{ id: number }> = []

  constructor() {
    FakeWorker.instances.push(this)
  }

  postMessage(message: { id: number }): void {
    this.messages.push(message)
  }

  terminate(): void {
    this.terminated = true
  }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  FakeWorker.instances = []
})

describe('puzzle worker lifecycle', () => {
  it('terminates a timed-out worker and retries on a fresh instance', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('Worker', FakeWorker)
    const first = generateOffThread('Default6x6', 'Easy', 1n)
    const rejected = expect(first).rejects.toThrow('Puzzle work took too long.')
    await vi.advanceTimersByTimeAsync(30_000)
    await rejected
    expect(FakeWorker.instances).toHaveLength(1)
    expect(FakeWorker.instances[0]?.terminated).toBe(true)

    const second = generateOffThread('Default6x6', 'Easy', 2n)
    expect(FakeWorker.instances).toHaveLength(2)
    const worker = FakeWorker.instances[1]!
    const id = worker.messages[0]!.id
    worker.onmessage?.({ data: {
      id,
      ok: true,
      puzzle: {
        type: 'Default6x6', difficulty: 'Easy', puzzle: Array.from({ length: 36 }, () => 0),
        solution: Array.from({ length: 36 }, () => 1), seed: '2', emptyCells: 36,
      },
    } } as MessageEvent)
    await expect(second).resolves.toMatchObject({ seed: '2' })
    expect(worker.terminated).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
  })
})
