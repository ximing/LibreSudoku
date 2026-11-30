/** mulberry32. The seed is taken from the low 32 bits of a wider seed. */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

export function randomFromSeed(seed: bigint): () => number {
  const mixed = seed ^ (seed >> 32n)
  const low = Number(mixed & 0xffffffffn)
  return mulberry32(low)
}

export function randomSeed(): bigint {
  const bytes = new Uint8Array(8)
  crypto.getRandomValues(bytes)
  let seed = 0n
  for (const byte of bytes) seed = (seed << 8n) | BigInt(byte)
  return seed
}

export function indexPicker(random: () => number): (count: number) => number {
  return (count: number) => {
    if (count <= 1) return 0
    return Math.floor(random() * count)
  }
}
