// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { consumeOidcCallback, createOidcProof, savePendingOidc } from './oidc.ts'

const state = 's'.repeat(43), ticket = 't'.repeat(43), verifier = 'v'.repeat(43)
const base = 'https://shudu.aimo.plus'
const pending = () => ({ state, verifier, base, userId: null, createdAt: Date.now() })
const consume = (server = base, userId: string | null = null) => consumeOidcCallback(sessionStorage, location, history, server, userId)
beforeEach(() => {
  sessionStorage.clear()
  history.replaceState(null, '', `/#oidc_ticket=${ticket}&oidc_state=${state}`)
})

describe('browser OIDC handoff', () => {
  it('generates fresh S256 proofs', async () => {
    const a = await createOidcProof(), b = await createOidcProof()
    expect(a.verifier).toMatch(/^[\w-]{43}$/)
    expect(a.challenge).toMatch(/^[\w-]{43}$/)
    expect(a.verifier).not.toBe(b.verifier)
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(a.verifier))
    expect(a.challenge).toBe(btoa(String.fromCharCode(...new Uint8Array(digest))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, ''))
  })
  it('consumes the proof once and immediately removes the fragment', () => {
    savePendingOidc(sessionStorage, pending())
    expect(consume()).toEqual({ ticket, verifier })
    expect(location.hash).toBe('')
    expect(sessionStorage.length).toBe(0)
    expect(consume()).toBeNull()
    history.replaceState(null, '', `/#oidc_ticket=${ticket}&oidc_state=${state}`)
    expect(() => consume()).toThrow()
  })
  it.each([
    { state: 'wrong' }, { verifier: '' }, { createdAt: Date.now() - 700_000 },
    { createdAt: Date.now() + 700_000 }, { createdAt: null }, { base: 'https://other.test' }, { userId: 'other' },
  ])('rejects mismatched or expired pending login: %j', patch => {
    sessionStorage.setItem('libresudoku.oidc.pending', JSON.stringify({ ...pending(), ...patch }))
    expect(() => consume()).toThrow()
    expect(location.hash).toBe('')
    expect(sessionStorage.length).toBe(0)
  })
  it('handles provider denial and missing pending login', () => {
    expect(() => consume()).toThrow()
    savePendingOidc(sessionStorage, pending())
    history.replaceState(null, '', `/#oidc_error=OIDC_DENIED&oidc_state=${state}`)
    expect(() => consume()).toThrow('did not complete')
  })
})
