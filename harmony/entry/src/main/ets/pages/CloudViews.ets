import { IconAction } from '../components/Navigation'
import { clearBackHandler, setBackHandler } from '../ui/BackHandler'
import { CloudSyncService, SyncOutcome, SyncStrategy } from '../cloud/CloudSyncService'
import {
  CloudUser,
  CloudSnapshot,
  LeaderboardEntry,
  LeaderboardResponse
} from '../core/CloudCodec'
import { formatDurationSec } from '../core/GameEngine'
import { todayIsoDate } from '../core/Random'
import {
  GameDifficulty,
  GameType,
  PLAYABLE_DIFFICULTIES,
  PLAYABLE_GAME_TYPES
} from '../core/Types'
import { AdaptiveLayoutPlan } from '../core/Viewport'
import { ResolvedLang, difficultyLabel, formatRelativeTime, gameTypeLabel, t } from '../i18n/Strings'
import { AVATAR_PALETTE, AVATAR_TEXT, ThemePalette } from '../theme/Palette'
import { sharedUi } from '../ui/LiveModel'

// Keep only the fields rendered on the account page in reactive state.
class AccountSummary {
  user: CloudUser | null = sharedUi.cloudState.user
  serverBaseUrl: string = sharedUi.cloudState.serverBaseUrl
  lastSyncAt: number | null = sharedUi.cloudState.lastSyncAt
  revision: number = sharedUi.cloudState.revision
  pendingCount: number = sharedUi.cloudState.pendingScores.length
}

@Component
export struct AccountView {
  @Prop lang: ResolvedLang = 'zh'
  @Prop dataVersion: number = 0
  @StorageProp('uiTick') @Watch('onUiTick') uiTick: number = 0
  @State private account: AccountSummary = new AccountSummary()
  @Require cloudService: CloudSyncService
  @State layout: AdaptiveLayoutPlan = sharedUi.layout
  @State palette: ThemePalette = sharedUi.palette

  onBack: () => void = () => {}
  onOpenBrowser: (url: string) => void = () => {}
  onNotify: (msg: string) => void = () => {}
  onStateRefreshed: () => void = () => {}

  @State private oidcEnabled: boolean = false
  @State private busy: boolean = false
  @State private isRegisterMode: boolean = false
  @State private username: string = ''
  @State private password: string = ''
  @State private displayName: string = ''
  @State private email: string = ''

  // Edit profile modal
  @State private showEditProfile: boolean = false
  @State private editName: string = ''
  @State private editAvatarSeed: number = 0

  // Bind guest modal
  @State private showBindGuest: boolean = false
  @State private bindUsername: string = ''
  @State private bindPassword: string = ''
  @State private bindEmail: string = ''

  // Server card
  @State private serverExpanded: boolean = false
  @State private serverUrlInput: string = ''
  @State private serverStatusMsg: string = ''
  @State private lastSyncError: string = ''
  @State private showForcePullConfirm: boolean = false

  // Conflict resolution
  @State private conflictSnapshot: CloudSnapshot | null = null

  aboutToDisappear(): void {
    clearBackHandler('account')
  }

  aboutToAppear(): void {
    setBackHandler('account', (overlayOnly: boolean): boolean => {
      if (this.showForcePullConfirm) this.showForcePullConfirm = false
      else if (this.conflictSnapshot !== null) this.conflictSnapshot = null
      else if (this.showEditProfile) this.showEditProfile = false
      else if (this.showBindGuest) this.showBindGuest = false
      else return false
      return true
    })
    this.onUiTick()
    this.serverUrlInput = this.account.serverBaseUrl
    this.refreshOidcAvailability()
  }

  private onUiTick(): void {
    if (this.uiTick <= 0) return
    this.account = new AccountSummary()
    this.layout = sharedUi.layout
    this.palette = sharedUi.palette
  }

  private async refreshOidcAvailability(): Promise<void> {
    this.oidcEnabled = await this.cloudService.checkOidcEnabled()
  }

  private avatarBg(seed: number): string {
    return AVATAR_PALETTE[Math.abs(seed) % AVATAR_PALETTE.length]
  }

  private async runSync(strategy: SyncStrategy): Promise<void> {
    this.busy = true
    this.lastSyncError = ''
    try {
      const outcome: SyncOutcome = await this.cloudService.syncNow(strategy)
      this.onStateRefreshed()
      if (outcome.kind === 'conflict' && outcome.serverSnapshot) {
        this.conflictSnapshot = outcome.serverSnapshot
      } else if (outcome.kind === 'restored') {
        this.onNotify(t(`已从云端恢复（v${outcome.revision}）`, `Restored from cloud (v${outcome.revision})`, this.lang))
      } else if (outcome.kind === 'synced') {
        this.onNotify(t(`云端同步完成（v${outcome.revision}）`, `Synced (v${outcome.revision})`, this.lang))
      } else {
        this.lastSyncError = outcome.message
        this.onNotify(outcome.message)
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('同步失败', 'Sync failed', this.lang)
      this.lastSyncError = msg
      this.onNotify(msg)
    } finally {
      this.busy = false
    }
  }

  private async startAimoOidc(mode: 'login' | 'bind'): Promise<void> {
    this.busy = true
    try {
      const authUrl = await this.cloudService.startOidcAuth(mode)
      this.onStateRefreshed()
      this.onOpenBrowser(authUrl)
    } catch (err) {
      this.onNotify(err instanceof Error ? err.message : t('无法启动 Aimo 登录', 'Failed to start Aimo SSO', this.lang))
    } finally {
      this.busy = false
    }
  }

  private async submitCredentials(): Promise<void> {
    if (this.username.trim().length < 3 || this.password.length < 6) {
      this.onNotify(t('用户名至少 3 位，密码至少 6 位', 'Username ≥ 3 chars, password ≥ 6 chars', this.lang))
      return
    }
    this.busy = true
    try {
      if (this.isRegisterMode) {
        await this.cloudService.registerAccount(this.username, this.password, this.displayName, this.email)
      } else {
        await this.cloudService.signInPassword(this.username, this.password)
      }
      this.password = ''
      this.onStateRefreshed()
      await this.runSync(SyncStrategy.AUTO)
    } catch (err) {
      this.onNotify(err instanceof Error ? err.message : t('登录失败', 'Authentication failed', this.lang))
    } finally {
      this.busy = false
    }
  }

  @Builder
  private buildSignedOutSection() {
    Column({ space: 14 }) {
      Column({ space: 10 }) {
        Text(t('云端存档与全球排行榜', 'Cloud Sync & Global Leaderboards', this.lang))
          .fontSize(17)
          .fontWeight(FontWeight.Bold)
          .fontColor(this.palette.onSurface)
        Text(t(
          '日常游玩完全离线可用。登录可选 Aimo 统一账号、游客一键开启或用户名密码，支持跨设备同步与全球榜单。',
          'Offline play always works without an account. Sign in via Aimo SSO, quick guest, or username & password for cloud sync and leaderboards.',
          this.lang
        ))
          .fontSize(13)
          .lineHeight(19)
          .fontColor(this.palette.onSurfaceMuted)

        if (this.oidcEnabled) {
          Button(t('使用 Aimo 账号一键登录', 'Sign in with Aimo SSO', this.lang))
            .width('100%')
            .height(48)
            .fontSize(15)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.palette.onPrimary)
            .backgroundColor(this.palette.primary)
            .borderRadius(12)
            .enabled(!this.busy)
            .onClick(() => { this.startAimoOidc('login') })

          Button(t('快速游客体验', 'Quick Guest Start', this.lang))
            .width('100%')
            .height(42)
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .fontColor(this.palette.onPrimaryContainer)
            .backgroundColor(this.palette.primaryContainer)
            .borderRadius(12)
            .enabled(!this.busy)
            .onClick(async () => {
              this.busy = true
              try {
                await this.cloudService.signInGuest()
                this.onStateRefreshed()
                await this.runSync(SyncStrategy.AUTO)
              } catch (err) {
                this.onNotify(err instanceof Error ? err.message : t('游客登录失败', 'Guest sign-in failed', this.lang))
              } finally {
                this.busy = false
              }
            })
        } else {
          Button(t('一键游客登录', 'One-Tap Guest Sign In', this.lang))
            .width('100%')
            .height(48)
            .fontSize(15)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.palette.onPrimary)
            .backgroundColor(this.palette.primary)
            .borderRadius(12)
            .enabled(!this.busy)
            .onClick(async () => {
              this.busy = true
              try {
                await this.cloudService.signInGuest()
                this.onStateRefreshed()
                await this.runSync(SyncStrategy.AUTO)
              } catch (err) {
                this.onNotify(err instanceof Error ? err.message : t('游客登录失败', 'Guest sign-in failed', this.lang))
              } finally {
                this.busy = false
              }
            })
        }
      }
      .width('100%')
      .padding(16)
      .backgroundColor(this.palette.surfaceCard)
      .borderRadius(22)


      // Username & password card
      Column({ space: 10 }) {
        Row({ space: 8 }) {
          Text(t('账号登录', 'Sign In', this.lang))
            .layoutWeight(1).height(40).textAlign(TextAlign.Center).fontSize(13).fontWeight(FontWeight.Medium)
            .fontColor(!this.isRegisterMode ? this.palette.onPrimary : this.palette.onSurface)
            .backgroundColor(!this.isRegisterMode ? this.palette.primary : this.palette.surfaceLow)
            .borderRadius(9)
            .onClick(() => { this.isRegisterMode = false })
          Text(t('注册新账号', 'Register', this.lang))
            .layoutWeight(1).height(40).textAlign(TextAlign.Center).fontSize(13).fontWeight(FontWeight.Medium)
            .fontColor(this.isRegisterMode ? this.palette.onPrimary : this.palette.onSurface)
            .backgroundColor(this.isRegisterMode ? this.palette.primary : this.palette.surfaceLow)
            .borderRadius(9)
            .onClick(() => { this.isRegisterMode = true })
        }
        .width('100%')

        TextInput({ placeholder: t('用户名（3–24 位字母数字下划线）', 'Username (3–24 chars)', this.lang), text: this.username })
          .fontColor(this.palette.onSurface).placeholderColor(this.palette.onSurfaceMuted).caretColor(this.palette.primary)
          .onChange((v: string) => { this.username = v })
          .backgroundColor(this.palette.surfaceLow).borderRadius(20)

        TextInput({ placeholder: t('密码（至少 6 位）', 'Password (≥ 6 chars)', this.lang), text: this.password })
          .fontColor(this.palette.onSurface).placeholderColor(this.palette.onSurfaceMuted).caretColor(this.palette.primary)
          .type(InputType.Password)
          .onChange((v: string) => { this.password = v })
          .backgroundColor(this.palette.surfaceLow).borderRadius(20)

        if (this.isRegisterMode) {
          TextInput({ placeholder: t('邮箱（Aimo 统一账号必填）', 'Email (required for unified account)', this.lang), text: this.email })
            .fontColor(this.palette.onSurface).placeholderColor(this.palette.onSurfaceMuted).caretColor(this.palette.primary)
            .onChange((v: string) => { this.email = v })
            .backgroundColor(this.palette.surfaceLow).borderRadius(20)
          TextInput({ placeholder: t('昵称（可选）', 'Display name (optional)', this.lang), text: this.displayName })
            .fontColor(this.palette.onSurface).placeholderColor(this.palette.onSurfaceMuted).caretColor(this.palette.primary)
            .onChange((v: string) => { this.displayName = v })
            .backgroundColor(this.palette.surfaceLow).borderRadius(20)
        }

        Button(
          this.busy
            ? t('请稍候…', 'Please wait…', this.lang)
            : (this.isRegisterMode ? t('创建账号', 'Create Account', this.lang) : t('登录', 'Sign In', this.lang))
        )
          .width('100%')
          .height(44)
          .fontColor(this.palette.onPrimary)
          .backgroundColor(this.palette.primary)
          .borderRadius(22)
          .enabled(!this.busy)
          .onClick(() => { this.submitCredentials() })
      }
      .width('100%')
      .padding(16)
      .backgroundColor(this.palette.surfaceCard)
      .borderRadius(22)

    }
    .width('100%')
  }

  @Builder
  private buildSignedInSection() {
    Column({ space: 14 }) {
      // Profile card
      Column({ space: 12 }) {
        Row({ space: 12 }) {
          Row() {
            Text((this.account.user?.displayName ?? 'P').charAt(0).toUpperCase())
              .fontSize(20)
              .fontWeight(FontWeight.Bold)
              .fontColor(AVATAR_TEXT)
          }
          .width(50)
          .height(50)
          .justifyContent(FlexAlign.Center)
          .alignItems(VerticalAlign.Center)
          .backgroundColor(this.avatarBg(this.account.user?.avatarSeed ?? 0))
          .borderRadius(25)

          Column({ space: 3 }) {
            Text(this.account.user?.displayName ?? '')
              .fontSize(17)
              .fontWeight(FontWeight.Bold)
              .fontColor(this.palette.onSurface)
            Text(
              this.account.user?.username
                ? `@${this.account.user.username}`
                : t('快速游客账号', 'Quick Guest Account', this.lang)
            )
              .fontSize(12)
              .fontColor(this.palette.onSurfaceMuted)
          }
          .layoutWeight(1)
          .alignItems(HorizontalAlign.Start)

          Button(t('编辑资料', 'Edit', this.lang))
            .height(40)
            .fontSize(12)
            .fontColor(this.palette.onPrimaryContainer)
            .backgroundColor(this.palette.primaryContainer)
            .borderRadius(999)
            .padding({ left: 12, right: 12 })
            .onClick(() => {
              this.editName = this.account.user?.displayName ?? ''
              this.editAvatarSeed = this.account.user?.avatarSeed ?? 0
              this.showEditProfile = true
            })
        }
        .width('100%')

        Row({ space: 8 }) {
          if (this.account.user?.oidcLinked) {
            Text(t('已关联 Aimo 统一账号', 'Aimo Account Linked', this.lang))
              .fontSize(12)
              .fontWeight(FontWeight.Medium)
              .fontColor(this.palette.onPrimaryContainer)
              .padding({ left: 10, right: 10, top: 5, bottom: 5 }).constraintSize({ minHeight: 40, minWidth: 40 })
              .backgroundColor(this.palette.primaryContainer)
              .borderRadius(999)
          } else if (this.oidcEnabled) {
            Button(t('关联 Aimo 账号', 'Link Aimo Account', this.lang))
              .height(40)
              .fontSize(12)
              .fontColor(this.palette.onPrimary)
              .backgroundColor(this.palette.primary)
              .borderRadius(999)
              .padding({ left: 12, right: 12 })
              .enabled(!this.busy)
              .onClick(() => { this.startAimoOidc('bind') })
          }

          if (this.account.user?.isGuest) {
            Button(t('绑定用户名密码', 'Bind Password', this.lang))
              .height(40)
              .fontSize(12)
              .fontColor(this.palette.onSurface)
              .backgroundColor(this.palette.surfaceLow)
              .borderRadius(999)
              .padding({ left: 12, right: 12 })
              .onClick(() => { this.showBindGuest = true })
          }
        }
        .width('100%')
      }
      .width('100%')
      .padding(16)
      .backgroundColor(this.palette.surfaceCard)
      .borderRadius(22)


      // Sync card
      Column({ space: 12 }) {
        Row() {
          Text(t('云端同步', 'Cloud Sync', this.lang))
            .fontSize(16)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.palette.onSurface)
          Blank()
          Text(`v${this.account.revision}`)
            .fontSize(12)
            .fontWeight(FontWeight.Medium)
            .fontColor(this.palette.primary)
            .padding({ left: 8, right: 8, top: 3, bottom: 3 })
            .backgroundColor(this.palette.primaryContainer)
            .borderRadius(999)
        }
        .width('100%')

        Text(
          t(
            `上次同步：${formatRelativeTime(this.account.lastSyncAt, this.lang)} · 待上传成绩：${this.account.pendingCount}`,
            `Last sync: ${formatRelativeTime(this.account.lastSyncAt, this.lang)} · Pending scores: ${this.account.pendingCount}`,
            this.lang
          )
        )
          .fontSize(12)
          .fontColor(this.palette.onSurfaceMuted)
          .width('100%')

        if (this.lastSyncError.length > 0) {
          Text(this.lastSyncError.replace(/\s+/g, ' ').slice(0, 180))
            .fontSize(12)
            .fontColor(this.palette.onErrorContainer)
            .width('100%')
            .padding(10)
            .backgroundColor(this.palette.errorContainer)
            .borderRadius(20)
        }

        Row({ space: 10 }) {
          Button(this.busy ? t('同步中…', 'Syncing…', this.lang) : t('立即同步', 'Sync Now', this.lang))
            .layoutWeight(1)
            .height(42)
            .fontColor(this.palette.onPrimary)
            .backgroundColor(this.palette.primary)
            .borderRadius(22)
            .enabled(!this.busy)
            .onClick(() => { this.runSync(SyncStrategy.AUTO) })

          Button(t('从云端恢复', 'Restore Cloud', this.lang))
            .layoutWeight(1)
            .height(42)
            .fontColor(this.palette.onPrimaryContainer)
            .backgroundColor(this.palette.primaryContainer)
            .borderRadius(22)
            .enabled(!this.busy)
            .onClick(() => { this.showForcePullConfirm = true })
        }
        .width('100%')
      }
      .width('100%')
      .padding(16)
      .backgroundColor(this.palette.surfaceCard)
      .borderRadius(22)


      Button(t('退出登录', 'Sign Out', this.lang))
        .width('100%')
        .height(44)
        .fontColor(this.palette.error)
        .backgroundColor(this.palette.errorContainer)
        .borderRadius(12)
        .enabled(!this.busy)
        .onClick(async () => {
          this.busy = true
          try {
            await this.cloudService.signOut()
            this.onStateRefreshed()
            this.onNotify(t('已退出云端账号', 'Signed out', this.lang))
          } finally {
            this.busy = false
          }
        })
    }
    .width('100%')
  }

  @Builder
  private buildServerCard() {
    Column({ space: 10 }) {
      Row() {
        Column({ space: 2 }) {
          Text(t('云端服务器地址', 'Cloud Server URL', this.lang))
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .fontColor(this.palette.onSurface)
          Text(this.account.serverBaseUrl)
            .fontSize(12)
            .fontColor(this.palette.onSurfaceMuted)
        }
        .layoutWeight(1)
        .alignItems(HorizontalAlign.Start)

        SymbolGlyph(this.serverExpanded ? $r('sys.symbol.chevron_up') : $r('sys.symbol.chevron_down'))
          .fontSize(17).fontColor([this.palette.onSurfaceMuted])
      }
      .width('100%')
      .onClick(() => { this.serverExpanded = !this.serverExpanded })

      if (this.serverExpanded) {
        TextInput({ text: this.serverUrlInput, placeholder: 'https://shudu.aimo.plus' })
          .fontColor(this.palette.onSurface).placeholderColor(this.palette.onSurfaceMuted).caretColor(this.palette.primary)
          .onChange((v: string) => { this.serverUrlInput = v })
          .backgroundColor(this.palette.surfaceLow)
          .borderRadius(20)

        Row({ space: 10 }) {
          Button(t('测试连接', 'Test', this.lang))
            .layoutWeight(1).height(40).fontColor(this.palette.onSurface).backgroundColor(this.palette.surfaceLow).borderRadius(20)
            .onClick(async () => {
              const ok = await this.cloudService.testConnection(this.serverUrlInput)
              this.serverStatusMsg = ok ? t('连接成功', 'Connected', this.lang) : t('连接失败', 'Unreachable', this.lang)
            })
          Button(t('验证并保存', 'Verify & Save', this.lang))
            .layoutWeight(1).height(40).fontColor(this.palette.onPrimary).backgroundColor(this.palette.primary).borderRadius(20)
            .onClick(async () => {
              const ok = await this.cloudService.testConnection(this.serverUrlInput)
              if (!ok) {
                this.serverStatusMsg = t('服务器不可达，未更改配置', 'Server unreachable; URL not saved', this.lang)
                return
              }
              await this.cloudService.setServerUrl(this.serverUrlInput)
              this.onStateRefreshed()
              await this.refreshOidcAvailability()
              this.serverStatusMsg = t('已验证并保存', 'Verified and saved', this.lang)
              this.onNotify(t('服务器地址已更新', 'Server URL saved', this.lang))
            })
        }
        .width('100%')

        if (this.serverStatusMsg.length > 0) {
          Text(this.serverStatusMsg).fontSize(12).fontColor(this.palette.primary).width('100%')
        }
      }
    }
    .width('100%')
    .padding(16)
    .backgroundColor(this.palette.surfaceCard)
    .borderRadius(22)

  }

  build() {
    Stack() {
      Column({ space: 10 }) {
        Row({ space: 10 }) {
          IconAction({ label: t('返回', 'Back', this.lang), tint: this.palette.onSurface, onPress: () => { this.onBack() } })
          Text(t('账号与云同步', 'Cloud Account', this.lang))
            .fontSize(22).maxFontSize(22).minFontSize(16).maxLines(1).fontWeight(FontWeight.Bold).fontColor(this.palette.onSurface)
            .layoutWeight(1)
        }
        .width('100%')

        Scroll() {
          Column({ space: 14 }) {
            if (this.account.user) {
              this.buildSignedInSection()
            } else {
              this.buildSignedOutSection()
            }
            this.buildServerCard()
          }
          .width('100%')
          .constraintSize({ maxWidth: 540 })
          .padding({ bottom: 24 })
        }
        .width('100%')
        .layoutWeight(1).align(Alignment.Top)
        .scrollBar(BarState.Off)
        .edgeEffect(EdgeEffect.Spring)
      }
      .width('100%')
      .height('100%')
      .alignItems(HorizontalAlign.Center)
      .padding({ left: this.layout.pagePaddingH, right: this.layout.pagePaddingH, top: 6, bottom: 12 })

      // Edit Profile Dialog
      if (this.showEditProfile) {
        Stack({ alignContent: Alignment.Center }) {
          Column().width('100%').height('100%').backgroundColor(this.palette.dialogMask).onClick(() => { this.showEditProfile = false })
          Column({ space: 12 }) {
            Text(t('编辑资料', 'Edit Profile', this.lang))
              .fontSize(17).fontWeight(FontWeight.Bold).fontColor(this.palette.onSurface)
            TextInput({ text: this.editName, placeholder: t('昵称', 'Display Name', this.lang) })
              .fontColor(this.palette.onSurface).placeholderColor(this.palette.onSurfaceMuted).caretColor(this.palette.primary)
              .onChange((v: string) => { this.editName = v })
              .backgroundColor(this.palette.surfaceLow).borderRadius(20)
            Row({ space: 8 }) {
              ForEach([0, 1, 2, 3, 4, 5, 6, 7], (seed: number) => {
                Row()
                  .width(40)
                  .height(40)
                  .borderRadius(15)
                  .backgroundColor(AVATAR_PALETTE[seed])
                  .border({ width: 2.5, color: this.editAvatarSeed === seed ? this.palette.onSurface : '#00000000' })
                  .onClick(() => { this.editAvatarSeed = seed })
              }, (s: number) => `av_${s}`)
            }
            .width('100%')
            .justifyContent(FlexAlign.SpaceBetween)

            Row({ space: 10 }) {
              Button(t('取消', 'Cancel', this.lang))
                .layoutWeight(1).fontColor(this.palette.onSurface).backgroundColor(this.palette.surfaceLow)
                .onClick(() => { this.showEditProfile = false })
              Button(t('保存', 'Save', this.lang))
                .layoutWeight(1).fontColor(this.palette.onPrimary).backgroundColor(this.palette.primary)
                .onClick(async () => {
                  try {
                    await this.cloudService.updateProfile(this.editName, this.editAvatarSeed)
                    this.showEditProfile = false
                    this.onStateRefreshed()
                    this.onNotify(t('资料已更新', 'Profile updated', this.lang))
                  } catch (err) {
                    this.onNotify(err instanceof Error ? err.message : t('更新失败', 'Update failed', this.lang))
                  }
                })
            }.width('100%')
          }
          .width('86%').constraintSize({ maxWidth: 380 }).padding(20)
          .backgroundColor(this.palette.surfaceCard).borderRadius(22)
        }
        .width('100%').height('100%')
      }

      // Bind Guest Credentials Dialog
      if (this.showBindGuest) {
        Stack({ alignContent: Alignment.Center }) {
          Column().width('100%').height('100%').backgroundColor(this.palette.dialogMask).onClick(() => { this.showBindGuest = false })
          Column({ space: 10 }) {
            Text(t('升级游客账号', 'Bind Username & Password', this.lang))
              .fontSize(17).fontWeight(FontWeight.Bold).fontColor(this.palette.onSurface)
            TextInput({ text: this.bindUsername, placeholder: t('用户名', 'Username', this.lang) })
              .fontColor(this.palette.onSurface).placeholderColor(this.palette.onSurfaceMuted).caretColor(this.palette.primary)
              .onChange((v: string) => { this.bindUsername = v }).backgroundColor(this.palette.surfaceLow).borderRadius(20)
            TextInput({ text: this.bindPassword, placeholder: t('密码（至少 6 位）', 'Password', this.lang) })
              .fontColor(this.palette.onSurface).placeholderColor(this.palette.onSurfaceMuted).caretColor(this.palette.primary)
              .type(InputType.Password).onChange((v: string) => { this.bindPassword = v }).backgroundColor(this.palette.surfaceLow).borderRadius(20)
            TextInput({ text: this.bindEmail, placeholder: t('邮箱（统一账号必填）', 'Email', this.lang) })
              .fontColor(this.palette.onSurface).placeholderColor(this.palette.onSurfaceMuted).caretColor(this.palette.primary)
              .onChange((v: string) => { this.bindEmail = v }).backgroundColor(this.palette.surfaceLow).borderRadius(20)
            Row({ space: 10 }) {
              Button(t('取消', 'Cancel', this.lang))
                .layoutWeight(1).fontColor(this.palette.onSurface).backgroundColor(this.palette.surfaceLow)
                .onClick(() => { this.showBindGuest = false })
              Button(t('绑定', 'Bind', this.lang))
                .layoutWeight(1).fontColor(this.palette.onPrimary).backgroundColor(this.palette.primary)
                .onClick(async () => {
                  try {
                    await this.cloudService.bindPasswordCredentials(
                      this.bindUsername,
                      this.bindPassword,
                      this.account.user?.displayName ?? '',
                      this.bindEmail
                    )
                    this.showBindGuest = false
                    this.onStateRefreshed()
                    this.onNotify(t('账号绑定成功', 'Credentials linked', this.lang))
                  } catch (err) {
                    this.onNotify(err instanceof Error ? err.message : t('绑定失败', 'Bind failed', this.lang))
                  }
                })
            }.width('100%')
          }
          .width('86%').constraintSize({ maxWidth: 380 }).padding(20)
          .backgroundColor(this.palette.surfaceCard).borderRadius(22)
        }
        .width('100%').height('100%')
      }

      // Confirm Force Pull Dialog
      if (this.showForcePullConfirm) {
        Stack({ alignContent: Alignment.Center }) {
          Column().width('100%').height('100%').backgroundColor(this.palette.dialogMask).onClick(() => { this.showForcePullConfirm = false })
          Column({ space: 12 }) {
            Text(t('确认从云端恢复？', 'Restore from cloud?', this.lang))
              .fontSize(17).fontWeight(FontWeight.Bold).fontColor(this.palette.onSurface)
            Text(t('将用云端存档覆盖当前本机全部棋盘、进度与纪录。', 'Cloud save will overwrite all local boards, progress, and records.', this.lang))
              .fontSize(13).lineHeight(19).fontColor(this.palette.onSurfaceMuted)
            Row({ space: 10 }) {
              Button(t('取消', 'Cancel', this.lang))
                .layoutWeight(1).fontColor(this.palette.onSurface).backgroundColor(this.palette.surfaceLow)
                .onClick(() => { this.showForcePullConfirm = false })
              Button(t('确认覆盖本机', 'Restore', this.lang))
                .layoutWeight(1).fontColor(this.palette.onPrimary).backgroundColor(this.palette.primary)
                .onClick(() => {
                  this.showForcePullConfirm = false
                  this.runSync(SyncStrategy.FORCE_PULL)
                })
            }.width('100%')
          }
          .width('86%').constraintSize({ maxWidth: 380 }).padding(20)
          .backgroundColor(this.palette.surfaceCard).borderRadius(22)
        }
        .width('100%').height('100%')
      }

      // Sync Conflict Dialog
      if (this.conflictSnapshot) {
        Stack({ alignContent: Alignment.Center }) {
          Column().width('100%').height('100%').backgroundColor(this.palette.dialogMask)
          Column({ space: 12 }) {
            Text(t('检测到存档冲突', 'Cloud Sync Conflict', this.lang))
              .fontSize(17).fontWeight(FontWeight.Bold).fontColor(this.palette.onSurface)
            Text(t(
              `云端版本为 v${this.conflictSnapshot.revision}（来自 ${this.conflictSnapshot.deviceName || '其他设备'}），与本机数据不一致。请选择保留哪一份存档：`,
              `Cloud revision v${this.conflictSnapshot.revision} (from ${this.conflictSnapshot.deviceName || 'another device'}) differs from local progress. Choose which copy to keep:`,
              this.lang
            ))
              .fontSize(13).lineHeight(19).fontColor(this.palette.onSurfaceMuted)
            Button(t('保留本机并覆盖云端', 'Keep Local & Upload', this.lang))
              .width('100%').height(42).fontColor(this.palette.onPrimary).backgroundColor(this.palette.primary).borderRadius(22)
              .onClick(() => {
                this.conflictSnapshot = null
                this.runSync(SyncStrategy.FORCE_PUSH)
              })
            Button(t('使用云端存档覆盖本机', 'Use Cloud Save', this.lang))
              .width('100%').height(42).fontColor(this.palette.onPrimaryContainer).backgroundColor(this.palette.primaryContainer).borderRadius(22)
              .onClick(() => {
                this.conflictSnapshot = null
                this.runSync(SyncStrategy.FORCE_PULL)
              })
            Button(t('稍后处理', 'Cancel', this.lang))
              .width('100%').height(40).fontColor(this.palette.onSurfaceMuted).backgroundColor(Color.Transparent)
              .onClick(() => { this.conflictSnapshot = null })
          }
          .width('86%').constraintSize({ maxWidth: 400 }).padding(20)
          .backgroundColor(this.palette.surfaceCard).borderRadius(22)
        }
        .width('100%').height('100%')
      }
    }
    .width('100%')
    .height('100%')
  }
}

@Component
export struct LeaderboardView {
  @Prop lang: ResolvedLang = 'zh'
  @Prop initialTab: number = 0
  @Prop isSignedIn: boolean = false
  @StorageProp('uiTick') @Watch('onUiTick') uiTick: number = 0
  @Require cloudService: CloudSyncService
  @State layout: AdaptiveLayoutPlan = sharedUi.layout
  @State palette: ThemePalette = sharedUi.palette

  onBack: () => void = () => {}
  onOpenAccount: () => void = () => {}

  @State private tab: number = 0 // 0=Daily, 1=Fastest, 2=Streaks
  @State private selectedType: GameType = GameType.Default9x9
  @State private selectedDiff: GameDifficulty = GameDifficulty.Moderate
  @State private loading: boolean = false
  @State private errorMsg: string = ''
  @State private response: LeaderboardResponse | null = null
  private loadSeq: number = 0

  aboutToAppear(): void {
    this.onUiTick()
    this.tab = this.initialTab
    this.loadBoard()
  }

  private onUiTick(): void {
    if (this.uiTick <= 0) return
    this.layout = sharedUi.layout
    this.palette = sharedUi.palette
  }

  private async loadBoard(): Promise<void> {
    const seq = ++this.loadSeq
    this.loading = true
    this.errorMsg = ''
    try {
      let next: LeaderboardResponse
      if (this.tab === 0) {
        next = await this.cloudService.getDailyLeaderboard(todayIsoDate())
      } else if (this.tab === 1) {
        next = await this.cloudService.getClassicLeaderboard(this.selectedType, this.selectedDiff)
      } else {
        next = await this.cloudService.getStreakLeaderboard()
      }
      if (seq !== this.loadSeq) return
      this.response = next
    } catch (err) {
      if (seq !== this.loadSeq) return
      this.errorMsg = err instanceof Error ? err.message : t('加载排行榜失败', 'Failed to load leaderboard', this.lang)
    } finally {
      if (seq === this.loadSeq) this.loading = false
    }
  }

  private formatScore(entry: LeaderboardEntry): string {
    if (this.tab === 2) {
      return t(`${entry.dailyStreak}天 · 连胜 ${entry.bestStreak}`, `${entry.dailyStreak}d · Best ${entry.bestStreak}`, this.lang)
    }
    return formatDurationSec(Math.round(entry.durationMs / 1000))
  }

  private medalColor(rank: number): string {
    if (rank === 1) return this.palette.gold
    if (rank === 2) return this.palette.silver
    return this.palette.bronze
  }

  private podiumOrder(top: LeaderboardEntry[]): LeaderboardEntry[] {
    if (top.length === 3) return [top[1], top[0], top[2]] // Android 2-1-3 staggered podium
    return top
  }

  @Builder
  private buildPodium(top: LeaderboardEntry[]) {
    Row({ space: 10 }) {
      ForEach(this.podiumOrder(top), (entry: LeaderboardEntry) => {
        Column({ space: 6 }) {
          SymbolGlyph($r('sys.symbol.medal')).fontSize(entry.rank === 1 ? 28 : 22)
            .fontColor([this.medalColor(entry.rank)]).accessibilityText(String(entry.rank))
          Row() {
            Text(entry.displayName.charAt(0).toUpperCase())
              .fontSize(16).fontWeight(FontWeight.Bold).fontColor(AVATAR_TEXT)
          }
          .width(entry.rank === 1 ? 46 : 38)
          .height(entry.rank === 1 ? 46 : 38)
          .justifyContent(FlexAlign.Center).alignItems(VerticalAlign.Center)
          .backgroundColor(AVATAR_PALETTE[Math.abs(entry.avatarSeed) % AVATAR_PALETTE.length])
          .borderRadius(23)
          .border({ width: 2, color: this.medalColor(entry.rank) })

          Text(entry.displayName)
            .fontSize(12).fontWeight(FontWeight.Medium).fontColor(this.palette.onSurface)
            .maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis })
          Text(this.formatScore(entry))
            .fontSize(12).fontWeight(FontWeight.Bold).fontColor(this.palette.primary)
            .fontFeature('"tnum" 1')
        }
        .layoutWeight(1)
        .padding({ left: 10, right: 10, top: entry.rank === 1 ? 14 : 10, bottom: 12 })
        .margin({ top: entry.rank === 1 ? 0 : 14 })
        .backgroundColor(entry.isMe ? this.palette.primaryContainer : this.palette.surfaceCard)
        .borderRadius(20)
        .border({ width: 1.2, color: this.medalColor(entry.rank) })
        .alignItems(HorizontalAlign.Center)
      }, (e: LeaderboardEntry) => `pod_${e.userId}_${e.rank}`)
    }
    .width('100%')
    .alignItems(VerticalAlign.Bottom)
  }

  build() {
    Column({ space: 10 }) {
      Row({ space: 10 }) {
        IconAction({ label: t('返回', 'Back', this.lang), tint: this.palette.onSurface, onPress: () => { this.onBack() } })
        Text(t('全球排行榜', 'Leaderboards', this.lang))
          .minFontSize(14).maxFontSize(22).fontSize(22).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).fontWeight(FontWeight.Bold).fontColor(this.palette.onSurface).layoutWeight(1)
        if (this.response) {
          Text(t(`${this.response.totalPlayers} 位玩家`, `${this.response.totalPlayers} players`, this.lang))
            .fontSize(12).fontColor(this.palette.onSurfaceMuted)
        }
        IconAction({ glyph: $r('sys.symbol.arrow_clockwise'), label: t('刷新', 'Refresh', this.lang),
          tint: this.palette.onSurface, onPress: () => { this.loadBoard() } })
      }
      .width('100%')

      // 3 Tabs
      Row({ space: 8 }) {
        ForEach([0, 1, 2], (idx: number) => {
          Text(idx === 0 ? t('每日挑战', 'Daily', this.lang) : (idx === 1 ? t('竞速榜', 'Fastest', this.lang) : t('连胜榜', 'Streaks', this.lang)))
            .layoutWeight(1).height(40).textAlign(TextAlign.Center).fontSize(13).fontWeight(FontWeight.Medium)
            .fontColor(this.tab === idx ? this.palette.onPrimary : this.palette.onSurface)
            .backgroundColor(this.tab === idx ? this.palette.primary : this.palette.surfaceCard)
            .borderRadius(22)
            .border({ width: 1, color: this.tab === idx ? this.palette.primary : this.palette.outlineSoft })
            .onClick(() => {
              this.tab = idx
              this.loadBoard()
            })
        }, (idx: number) => `lbt_${idx}`)
      }
      .width('100%')

      if (this.tab === 0) {
        Text(t(`今日日期：${todayIsoDate()}`, `Today: ${todayIsoDate()}`, this.lang))
          .fontSize(12).fontColor(this.palette.onSurfaceMuted).width('100%')
      } else if (this.tab === 1) {
        Scroll() {
          Row({ space: 6 }) {
            ForEach(PLAYABLE_DIFFICULTIES, (d: GameDifficulty) => {
              Text(difficultyLabel(d, this.lang))
                .fontSize(12).fontColor(this.selectedDiff === d ? this.palette.onPrimary : this.palette.onSurface)
                .padding({ left: 10, right: 10, top: 5, bottom: 5 }).constraintSize({ minHeight: 40, minWidth: 40 })
                .backgroundColor(this.selectedDiff === d ? this.palette.primary : this.palette.surfaceCard)
                .borderRadius(999)
                .onClick(() => {
                  this.selectedDiff = d
                  this.loadBoard()
                })
            }, (d: GameDifficulty) => `lbd_${d}`)
          }
        }
        .scrollable(ScrollDirection.Horizontal).scrollBar(BarState.Off).width('100%')

        Scroll() {
          Row({ space: 6 }) {
            ForEach(PLAYABLE_GAME_TYPES, (gt: GameType) => {
              Text(gameTypeLabel(gt, this.lang))
                .fontSize(12).fontColor(this.selectedType === gt ? this.palette.onPrimary : this.palette.onSurface)
                .padding({ left: 10, right: 10, top: 5, bottom: 5 }).constraintSize({ minHeight: 40, minWidth: 40 })
                .backgroundColor(this.selectedType === gt ? this.palette.primary : this.palette.surfaceCard)
                .borderRadius(999)
                .onClick(() => {
                  this.selectedType = gt
                  this.loadBoard()
                })
            }, (gt: GameType) => `lbgt_${gt}`)
          }
        }
        .scrollable(ScrollDirection.Horizontal).scrollBar(BarState.Off).width('100%')
      }

      if (this.loading) {
        Column() {
          LoadingProgress().width(36).height(36).color(this.palette.primary)
        }
        .width('100%').layoutWeight(1).justifyContent(FlexAlign.Center)
      } else if (this.errorMsg.length > 0) {
        Column({ space: 10 }) {
          Text(this.errorMsg).fontSize(14).fontColor(this.palette.error)
          Button(t('重试', 'Retry', this.lang))
            .height(40).padding({ left: 20, right: 20 })
            .fontColor(this.palette.onPrimary).backgroundColor(this.palette.primary).borderRadius(999)
            .onClick(() => { this.loadBoard() })
        }
        .width('100%').layoutWeight(1).justifyContent(FlexAlign.Center)
      } else if (this.response && this.response.entries.length > 0) {
        Scroll() {
          Column({ space: 10 }) {
            this.buildPodium(this.response.entries.slice(0, 3))

            ForEach(this.response.entries.slice(3), (entry: LeaderboardEntry) => {
              Row({ space: 10 }) {
                Text(`#${entry.rank}`)
                  .width(40).fontSize(13).fontWeight(FontWeight.Bold).fontColor(this.palette.onSurfaceMuted)
                  .fontFeature('"tnum" 1')
                Row() {
                  Text(entry.displayName.charAt(0).toUpperCase()).fontSize(13).fontWeight(FontWeight.Bold).fontColor(AVATAR_TEXT)
                }
                .width(40).height(40).justifyContent(FlexAlign.Center).alignItems(VerticalAlign.Center)
                .backgroundColor(AVATAR_PALETTE[Math.abs(entry.avatarSeed) % AVATAR_PALETTE.length])
                .borderRadius(15)
                Text(entry.displayName)
                  .fontSize(14).fontWeight(entry.isMe ? FontWeight.Bold : FontWeight.Medium)
                  .fontColor(this.palette.onSurface).layoutWeight(1)
                  .maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis })
                Text(this.formatScore(entry))
                  .fontSize(13).fontWeight(FontWeight.Bold).fontColor(this.palette.primary)
                  .fontFeature('"tnum" 1')
              }
              .width('100%').padding(12)
              .backgroundColor(entry.isMe ? this.palette.primaryContainer : this.palette.surfaceCard)
              .borderRadius(12)
            }, (e: LeaderboardEntry) => `lbr_${e.userId}_${e.rank}`)
          }
          .width('100%').padding({ bottom: 12 })
        }
        .width('100%').layoutWeight(1).align(Alignment.Top).scrollBar(BarState.Off).edgeEffect(EdgeEffect.Spring)
      } else {
        Column() {
          Text(t('暂无上榜成绩，快来抢占榜首！', 'No scores yet — claim the first spot!', this.lang))
            .fontSize(14).fontColor(this.palette.onSurfaceMuted)
        }
        .width('100%').layoutWeight(1).justifyContent(FlexAlign.Center)
      }

      // Sticky MyRankBar
      Row({ space: 10 }) {
        if (!this.isSignedIn) {
          Text(t('登录云端账号以参与全球榜单', 'Sign in to appear on leaderboards', this.lang))
            .fontSize(13).fontColor(this.palette.onSurface).layoutWeight(1)
          Button(t('去登录', 'Sign In', this.lang))
            .height(40).fontSize(12).fontColor(this.palette.onPrimary).backgroundColor(this.palette.primary).borderRadius(999)
            .padding({ left: 14, right: 14 })
            .onClick(() => { this.onOpenAccount() })
        } else if (this.response?.myEntry) {
          Text(`#${this.response.myEntry.rank}`)
            .fontSize(15).fontWeight(FontWeight.Bold).fontColor(this.palette.primary)
          Row() {
            Text(this.response.myEntry.displayName.charAt(0).toUpperCase())
              .fontSize(13).fontWeight(FontWeight.Bold).fontColor(AVATAR_TEXT)
          }
          .width(28).height(28).justifyContent(FlexAlign.Center).alignItems(VerticalAlign.Center)
          .backgroundColor(AVATAR_PALETTE[Math.abs(this.response.myEntry.avatarSeed) % AVATAR_PALETTE.length])
          .borderRadius(20)
          Text(this.response.myEntry.displayName)
            .fontSize(14).fontWeight(FontWeight.Medium).fontColor(this.palette.onSurface).layoutWeight(1)
          Text(this.formatScore(this.response.myEntry))
            .fontSize(14).fontWeight(FontWeight.Bold).fontColor(this.palette.primary).fontFeature('"tnum" 1')
        } else {
          Text(t('当前分类暂无你的成绩', 'No score in this category yet', this.lang))
            .fontSize(13).fontColor(this.palette.onSurfaceMuted).layoutWeight(1)
        }
      }
      .width('100%')
      .constraintSize({ maxWidth: 600 })
      .padding({ left: 16, right: 16, top: 10, bottom: 10 })
      .backgroundColor(this.palette.surfaceCard)
      .borderRadius(20)

    }
    .width('100%')
    .height('100%')
    .constraintSize({ maxWidth: 680 })
    .alignItems(HorizontalAlign.Center)
    .padding({ left: this.layout.pagePaddingH, right: this.layout.pagePaddingH, top: 6, bottom: 12 })
  }
}
