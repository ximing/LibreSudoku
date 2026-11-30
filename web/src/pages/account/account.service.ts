import { Service } from '@rabjs/react'
import { AppStore } from '../../app/store.ts'

export class AccountService extends Service {
  oidcBusy = false
  server = ''
  serverMessage: string | null = null
  authMessage: string | null = null
  username = ''
  password = ''
  displayName = ''
  avatarSeed = '0'

  private get store(): AppStore {
    return this.resolve(AppStore)
  }

  initialize(): void {
    this.server = this.store.getSnapshot().serverUrl
    this.syncProfile()
  }

  syncProfile(): void {
    const user = this.store.getSnapshot().session?.user
    this.displayName = user?.displayName ?? ''
    this.avatarSeed = String(user?.avatarSeed ?? 0)
  }

  setServer(value: string): void { this.server = value }
  setUsername(value: string): void { this.username = value }
  setPassword(value: string): void { this.password = value }
  setDisplayName(value: string): void { this.displayName = value }
  setAvatarSeed(value: string): void { this.avatarSeed = value }

  saveServer(): void {
    this.serverMessage = this.store.setServerUrl(this.server)
  }

  async saveProfile(): Promise<void> {
    const seed = Number(this.avatarSeed)
    if (!Number.isInteger(seed) || seed < 0 || seed > 2147483647) {
      this.authMessage = 'avatar-invalid'
      return
    }
    this.authMessage = await this.store.updateProfile({ displayName: this.displayName.trim(), avatarSeed: seed })
  }

  async oidc(): Promise<void> {
    if (this.oidcBusy) return
    this.oidcBusy = true
    try { this.authMessage = await this.store.startOidc() }
    finally { this.oidcBusy = false }
  }

  async guest(): Promise<void> {
    this.authMessage = await this.store.oneTap(this.displayName.trim() || undefined)
  }

  async login(): Promise<void> {
    this.authMessage = await this.store.login(this.username.trim(), this.password)
    this.password = ''
  }

  async register(): Promise<void> {
    this.authMessage = await this.store.register(this.username.trim(), this.password, this.displayName.trim() || undefined)
    this.password = ''
  }

  async bind(): Promise<void> {
    this.authMessage = await this.store.bind(this.username.trim(), this.password, this.displayName.trim() || undefined)
    this.password = ''
  }
}
