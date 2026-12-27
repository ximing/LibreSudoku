import {
  CloudSnapshot,
  CloudUser,
  LeaderboardResponse,
  computeJsonChecksum,
  computePayloadChecksum,
  decodeCloudBackupPayload,
  encodeCloudBackupPayload,
  parseOidcCallbackUri,
  validateCloudBackup
} from '../core/CloudCodec'
import { generatePkcePair } from '../core/Sha256'
import { GameDifficulty, GameType } from '../core/Types'
import { SudokuRepository } from '../data/Repository'
import { CloudApiClient, CloudApiError, normalizeBaseUrl } from './CloudClient'

export enum SyncStrategy {
  AUTO = 'AUTO',
  FORCE_PUSH = 'FORCE_PUSH',
  FORCE_PULL = 'FORCE_PULL'
}

export interface SyncOutcome {
  kind: 'synced' | 'restored' | 'conflict' | 'error' | 'not_signed_in'
  revision: number
  serverSnapshot: CloudSnapshot | null
  message: string
}

export class CloudSyncService {
  private repo: SudokuRepository
  private api: CloudApiClient
  private deviceName: string
  private refreshInFlight: Promise<string | null> | null = null

  constructor(repo: SudokuRepository, api: CloudApiClient, deviceName: string = 'HarmonyOS') {
    this.repo = repo
    this.api = api
    this.deviceName = deviceName
  }

  isSignedIn(): boolean {
    return this.repo.cloudState.accessToken !== null && this.repo.cloudState.user !== null
  }

  private baseUrl(): string {
    return normalizeBaseUrl(this.repo.cloudState.serverBaseUrl)
  }

  async setServerUrl(url: string): Promise<void> {
    const clean = normalizeBaseUrl(url)
    if (clean === this.baseUrl()) return
    await this.repo.updateCloudState((c) => {
      c.serverBaseUrl = clean
      c.accessToken = null
      c.refreshToken = null
      c.user = null
      c.revision = 0
      c.lastSyncAt = null
      c.pendingScores = []
      c.pendingOidc = null
    })
  }

  async testConnection(url?: string): Promise<boolean> {
    try {
      return await this.api.checkHealth(url ? normalizeBaseUrl(url) : this.baseUrl())
    } catch {
      return false
    }
  }

  async checkOidcEnabled(): Promise<boolean> {
    try {
      const status = await this.api.getOidcStatus(this.baseUrl())
      return status.enabled
    } catch {
      return false
    }
  }

  private async refreshAccessToken(): Promise<string | null> {
    if (this.refreshInFlight) return this.refreshInFlight
    const currentRefresh = this.repo.cloudState.refreshToken
    if (!currentRefresh) return null

    this.refreshInFlight = (async (): Promise<string | null> => {
      try {
        const res = await this.api.refresh(this.baseUrl(), currentRefresh)
        await this.repo.updateCloudState((c) => {
          c.accessToken = res.accessToken
          c.refreshToken = res.refreshToken
          c.user = res.user
        })
        return res.accessToken
      } catch (err) {
        if (err instanceof CloudApiError && err.status === 401) {
          await this.repo.updateCloudState((c) => {
            c.accessToken = null
            c.refreshToken = null
            c.user = null
          })
        }
        return null
      } finally {
        this.refreshInFlight = null
      }
    })()
    return this.refreshInFlight
  }

  private async withAuth<T>(fn: (token: string) => Promise<T>): Promise<T> {
    const token = this.repo.cloudState.accessToken
    if (!token) {
      throw new CloudApiError(401, 'not_signed_in', 'Not signed in')
    }
    try {
      return await fn(token)
    } catch (err) {
      if (err instanceof CloudApiError && err.status === 401) {
        const nextToken = await this.refreshAccessToken()
        if (nextToken) {
          return await fn(nextToken)
        }
      }
      throw err
    }
  }

  async signInGuest(displayName?: string): Promise<CloudUser> {
    const res = await this.api.oneTapGuest(
      this.baseUrl(),
      this.repo.cloudState.deviceKey,
      this.deviceName,
      displayName
    )
    await this.repo.updateCloudState((c) => {
      c.accessToken = res.accessToken
      c.refreshToken = res.refreshToken
      c.user = res.user
      c.revision = 0
    })
    return res.user
  }

  async registerAccount(
    username: string,
    password: string,
    displayName: string,
    email: string
  ): Promise<CloudUser> {
    const res = await this.api.register(
      this.baseUrl(),
      username,
      password,
      displayName,
      email,
      this.deviceName
    )
    await this.repo.updateCloudState((c) => {
      c.accessToken = res.accessToken
      c.refreshToken = res.refreshToken
      c.user = res.user
      c.revision = 0
    })
    return res.user
  }

  async signInPassword(username: string, password: string): Promise<CloudUser> {
    const res = await this.api.login(this.baseUrl(), username, password, this.deviceName)
    await this.repo.updateCloudState((c) => {
      c.accessToken = res.accessToken
      c.refreshToken = res.refreshToken
      c.user = res.user
      c.revision = 0
    })
    return res.user
  }

  async bindPasswordCredentials(
    username: string,
    password: string,
    displayName: string,
    email: string
  ): Promise<CloudUser> {
    const user = await this.withAuth((token: string): Promise<CloudUser> =>
      this.api.bindCredentials(this.baseUrl(), token, username, password, displayName, email)
    )
    await this.repo.updateCloudState((c) => {
      c.user = user
    })
    return user
  }

  async updateProfile(displayName: string, avatarSeed: number): Promise<CloudUser> {
    const user = await this.withAuth((token: string): Promise<CloudUser> =>
      this.api.updateProfile(this.baseUrl(), token, displayName, avatarSeed)
    )
    await this.repo.updateCloudState((c) => {
      c.user = user
    })
    return user
  }

  async startOidcAuth(mode: 'login' | 'bind'): Promise<string> {
    const pkce = generatePkcePair()
    const base = this.baseUrl()
    const token = mode === 'bind' ? this.repo.cloudState.accessToken : null
    const authorizeUrl = mode === 'bind'
      ? await this.withAuth((t: string): Promise<string> =>
          this.api.startMobileOidc(base, mode, pkce.challenge, this.deviceName, t)
        )
      : await this.api.startMobileOidc(base, mode, pkce.challenge, this.deviceName, token)

    if (
      (!authorizeUrl.startsWith('https://') && !authorizeUrl.startsWith('http://')) ||
      authorizeUrl.slice(0, authorizeUrl.indexOf('/', 8) > 0 ? authorizeUrl.indexOf('/', 8) : authorizeUrl.length).includes('@')
    ) {
      throw new Error('Invalid OIDC authorize URL')
    }

    await this.repo.updateCloudState((c) => {
      c.pendingOidc = {
        verifier: pkce.verifier,
        mode,
        baseUrl: base,
        userId: c.user ? c.user.id : null,
        startedAt: Math.floor(Date.now() / 1000)
      }
    })
    return authorizeUrl
  }

  async clearPendingOidc(): Promise<void> {
    await this.repo.updateCloudState((c) => {
      c.pendingOidc = null
    })
  }

  async handleOidcCallback(uri: string): Promise<CloudUser> {
    const parsed = parseOidcCallbackUri(uri)
    if (!parsed) {
      throw new Error('Invalid OIDC callback URI')
    }
    if (parsed.error) {
      await this.repo.updateCloudState((c) => {
        c.pendingOidc = null
      })
      if (parsed.error === 'access_denied') {
        throw new Error('Aimo sign-in was cancelled')
      }
      if (parsed.error === 'OIDC_HANDOFF' || parsed.error === 'expired') {
        throw new Error('Sign-in ticket expired, please try again')
      }
      throw new Error(`OIDC error: ${parsed.error}`)
    }
    const pending = this.repo.cloudState.pendingOidc
    if (!pending || !parsed.ticket) {
      throw new Error('No pending OIDC session found')
    }
    if (pending.baseUrl !== this.baseUrl() || pending.mode !== parsed.mode) {
      await this.repo.updateCloudState((c) => {
        c.pendingOidc = null
      })
      throw new Error('OIDC session mismatch')
    }
    const res = await this.api.exchangeMobileOidc(
      this.baseUrl(),
      parsed.ticket,
      pending.verifier,
      this.deviceName
    )
    if (!res.user.oidcLinked) {
      await this.repo.updateCloudState((c) => {
        c.pendingOidc = null
      })
      throw new Error('Server did not confirm Aimo account link')
    }
    if (parsed.mode === 'bind' && pending.userId && res.user.id !== pending.userId) {
      await this.repo.updateCloudState((c) => {
        c.pendingOidc = null
      })
      throw new Error('Bound account user ID mismatch')
    }
    await this.repo.updateCloudState((c) => {
      c.accessToken = res.accessToken
      c.refreshToken = res.refreshToken
      c.user = res.user
      c.pendingOidc = null
      if (parsed.mode === 'login') {
        c.revision = 0
      }
    })
    return res.user
  }

  async signOut(): Promise<void> {
    const refresh = this.repo.cloudState.refreshToken
    if (refresh) {
      try {
        await this.api.logout(this.baseUrl(), refresh)
      } catch {
        // Ignore network failure during logout
      }
    }
    await this.repo.updateCloudState((c) => {
      c.accessToken = null
      c.refreshToken = null
      c.user = null
      c.revision = 0
      c.lastSyncAt = null
      c.pendingOidc = null
    })
  }

  async flushPendingScores(): Promise<number> {
    if (!this.isSignedIn()) return 0
    const queue = this.repo.cloudState.pendingScores.slice()
    if (queue.length === 0) return 0
    const remaining = queue.slice()
    let flushed = 0
    for (let i = 0; i < queue.length; i++) {
      const score = queue[i]
      try {
        await this.withAuth((token: string) => this.api.submitScore(this.baseUrl(), token, score))
        remaining.shift()
        flushed++
      } catch {
        break
      }
    }
    await this.repo.updateCloudState((c) => {
      c.pendingScores = remaining
    })
    return flushed
  }

  async applyRemoteSnapshot(snapshot: CloudSnapshot): Promise<SyncOutcome> {
    if (!snapshot.exists || !snapshot.payloadJson) {
      return { kind: 'synced', revision: snapshot.revision, serverSnapshot: snapshot, message: 'No cloud save yet' }
    }
    if (snapshot.checksum.length > 0) {
      const computed = computeJsonChecksum(snapshot.payloadJson)
      const decodedCheck = decodeCloudBackupPayload(snapshot.payloadJson)
      const canonicalCheck = decodedCheck ? computePayloadChecksum(decodedCheck) : ''
      if (computed !== snapshot.checksum && canonicalCheck !== snapshot.checksum) {
        return { kind: 'error', revision: this.repo.cloudState.revision, serverSnapshot: snapshot, message: 'Checksum mismatch' }
      }
    }
    const decoded = decodeCloudBackupPayload(snapshot.payloadJson)
    if (!decoded) {
      return { kind: 'error', revision: this.repo.cloudState.revision, serverSnapshot: snapshot, message: 'Invalid cloud payload' }
    }
    const validationErr = validateCloudBackup(decoded)
    if (validationErr) {
      return { kind: 'error', revision: this.repo.cloudState.revision, serverSnapshot: snapshot, message: validationErr }
    }
    await this.repo.applyRestoredPayload(decoded)
    await this.repo.updateCloudState((c) => {
      c.revision = snapshot.revision
      c.lastSyncAt = Math.floor(Date.now() / 1000)
    })
    return { kind: 'restored', revision: snapshot.revision, serverSnapshot: snapshot, message: 'Restored from cloud' }
  }

  async syncNow(strategy: SyncStrategy = SyncStrategy.AUTO): Promise<SyncOutcome> {
    if (!this.isSignedIn()) {
      return { kind: 'not_signed_in', revision: 0, serverSnapshot: null, message: 'Not signed in' }
    }
    await this.flushPendingScores()

    const localPayload = this.repo.buildCloudPayload()
    const localJson = encodeCloudBackupPayload(localPayload)
    const localChecksum = computePayloadChecksum(localPayload)

    if (strategy === SyncStrategy.FORCE_PULL) {
      const remote = await this.withAuth((t: string): Promise<CloudSnapshot> =>
        this.api.getSnapshot(this.baseUrl(), t)
      )
      return await this.applyRemoteSnapshot(remote)
    }

    if (strategy === SyncStrategy.AUTO && this.repo.cloudState.revision === 0) {
      const remote = await this.withAuth((t: string): Promise<CloudSnapshot> =>
        this.api.getSnapshot(this.baseUrl(), t)
      )
      if (remote.exists) {
        if (remote.checksum === localChecksum) {
          await this.repo.updateCloudState((c) => {
            c.revision = remote.revision
            c.lastSyncAt = Math.floor(Date.now() / 1000)
          })
          return { kind: 'synced', revision: remote.revision, serverSnapshot: remote, message: 'Up to date' }
        }
        if (this.repo.boards.length === 0) {
          return await this.applyRemoteSnapshot(remote)
        }
        return {
          kind: 'conflict',
          revision: remote.revision,
          serverSnapshot: remote,
          message: 'Cloud save differs from local progress'
        }
      }
    }

    try {
      const force = strategy === SyncStrategy.FORCE_PUSH
      const uploaded = await this.withAuth((t: string): Promise<CloudSnapshot> =>
        this.api.putSnapshot(
          this.baseUrl(),
          t,
          this.repo.cloudState.revision,
          localJson,
          localChecksum,
          this.deviceName,
          force
        )
      )
      await this.repo.updateCloudState((c) => {
        c.revision = uploaded.revision
        c.lastSyncAt = Math.floor(Date.now() / 1000)
      })
      return { kind: 'synced', revision: uploaded.revision, serverSnapshot: uploaded, message: 'Synced' }
    } catch (err) {
      if (err instanceof CloudApiError && err.status === 409 && err.serverSnapshot) {
        if (err.serverSnapshot.checksum === localChecksum) {
          await this.repo.updateCloudState((c) => {
            c.revision = err.serverSnapshot!.revision
            c.lastSyncAt = Math.floor(Date.now() / 1000)
          })
          return {
            kind: 'synced',
            revision: err.serverSnapshot.revision,
            serverSnapshot: err.serverSnapshot,
            message: 'Up to date'
          }
        }
        return {
          kind: 'conflict',
          revision: err.serverSnapshot.revision,
          serverSnapshot: err.serverSnapshot,
          message: err.message
        }
      }
      const msg = err instanceof Error ? err.message : 'Sync failed'
      return { kind: 'error', revision: this.repo.cloudState.revision, serverSnapshot: null, message: msg }
    }
  }

  async getDailyLeaderboard(dateIso: string): Promise<LeaderboardResponse> {
    return await this.api.getDailyLeaderboard(this.baseUrl(), dateIso, this.repo.cloudState.accessToken)
  }

  async getClassicLeaderboard(type: GameType, difficulty: GameDifficulty): Promise<LeaderboardResponse> {
    return await this.api.getClassicLeaderboard(this.baseUrl(), type, difficulty, this.repo.cloudState.accessToken)
  }

  async getStreakLeaderboard(): Promise<LeaderboardResponse> {
    return await this.api.getStreakLeaderboard(this.baseUrl(), this.repo.cloudState.accessToken)
  }
}
