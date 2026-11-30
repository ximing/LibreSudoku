const KEY = 'libresudoku.oidc.pending'
const token = /^[A-Za-z0-9_-]{43}$/
type Pending = { verifier: string; state: string; base: string; userId: string | null; createdAt: number }

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

export async function createOidcProof(): Promise<{ verifier: string; challenge: string }> {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)))
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  return { verifier, challenge: base64url(new Uint8Array(digest)) }
}

export function savePendingOidc(storage: Storage, pending: Pending): void {
  storage.setItem(KEY, JSON.stringify(pending))
}

/** Remove the URL fragment and consume the tab-local proof before any async work. */
export function consumeOidcCallback(storage: Storage, location: Location, history: History, base: string, userId: string | null): { ticket: string; verifier: string } | null {
  const params = new URLSearchParams(location.hash.slice(1))
  if (!params.has('oidc_ticket') && !params.has('oidc_error')) return null
  history.replaceState(history.state, '', location.pathname + location.search)
  const raw = storage.getItem(KEY)
  storage.removeItem(KEY)
  const invalid = () => new Error('OIDC sign-in expired or could not be verified. Please try again.')
  if (!raw) throw invalid()
  let pending: Pending
  try { pending = JSON.parse(raw) as Pending } catch { throw invalid() }
  if (!pending || !token.test(pending.verifier) || pending.state !== params.get('oidc_state') || pending.base !== base || pending.userId !== userId || !Number.isFinite(pending.createdAt) || Date.now() - pending.createdAt > 600_000 || pending.createdAt > Date.now()) throw invalid()
  if (params.has('oidc_error')) throw new Error('OIDC sign-in did not complete. Please try again.')
  const ticket = params.get('oidc_ticket') ?? ''
  if (!token.test(ticket)) throw invalid()
  return { ticket, verifier: pending.verifier }
}
