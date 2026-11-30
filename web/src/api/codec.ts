export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** Compact JSON with sorted object keys. Null and undefined properties are omitted. */
export function canonicalStringify(value: unknown): string {
  if (value === null) return 'null'
  if (typeof value === 'string') return JSON.stringify(value)
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('Checksum input is not a finite number')
    return JSON.stringify(value)
  }
  if (Array.isArray(value)) return `[${value.map((item) => canonicalStringify(item)).join(',')}]`
  if (typeof value === 'object') {
    const entries = Object.entries(value).filter(([, item]) => item !== undefined && item !== null)
    entries.sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalStringify(item)}`).join(',')}}`
  }
  throw new Error('Checksum input is not JSON')
}

export async function payloadChecksum(payload: unknown): Promise<string> {
  return sha256Hex(canonicalStringify(payload))
}

export function normalizeServerUrl(input: string): string | null {
  let url: URL
  try {
    url = new URL(input.trim())
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  if (url.username || url.password || url.search || url.hash) return null
  const parts = url.pathname.split('/').filter(Boolean)
  if (parts.some((part) => part === '.' || part === '..')) return null
  const path = parts.length === 0 ? '' : `/${parts.join('/')}`
  return `${url.protocol}//${url.host}${path}`
}

export function configuredServerUrl(): string {
  const env = import.meta.env.VITE_API_BASE_URL
  if (typeof env === 'string' && env.trim()) return normalizeServerUrl(env) ?? 'https://shudu.aimo.plus'
  return 'https://shudu.aimo.plus'
}

export function createDeviceKey(): string {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}
