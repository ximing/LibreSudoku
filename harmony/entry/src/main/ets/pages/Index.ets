import { MainTab, MAIN_TABS, PrimaryTabs } from '../components/Navigation'
import { consumeBack } from '../ui/BackHandler'
import { common } from '@kit.AbilityKit'
import { SyncStrategy } from '../cloud/CloudSyncService'
import { buildLocalBackupJson, parseLocalBackupJson } from '../core/CloudCodec'
import {
  ActiveGameState,
  GameMoveResult,
  boardStringProgressRatio,
  cloneState,
  computeStatistics,
  createActiveGameState,
  recomputeErrors,
  toSavedGame
} from '../core/GameEngine'
import { bumpUiTick, sharedUi } from '../ui/LiveModel'
import { applyWindowKeepScreenOn } from '../entryability/EntryAbility'
import { todayIsoDate } from '../core/Random'
import { AppSettings, GameDifficulty, GameType } from '../core/Types'
import { AdaptiveLayoutPlan, HingeGeometry, ViewportMetrics, computeAdaptiveLayout } from '../core/Viewport'
import {
  AppServices,
  copyToClipboard,
  getAppServices,
  openExternalUrl,
  pickTextFile,
  readTextFromUri,
  saveTextFile
} from '../data/HarmonyPersistence'
import { ResolvedLang, resolveLang, t } from '../i18n/Strings'
import { ThemePalette, buildThemePalette } from '../theme/Palette'
import { AccountView, LeaderboardView } from './CloudViews'
import { FoldersView } from './FoldersView'
import { GameView } from './GameView'
import { HistoryView } from './HistoryView'
import { HomeView } from './HomeView'
import { AboutView, BackupView, LearnView, MoreView } from './LearnAndMoreView'
import { SettingsView } from './SettingsView'
import { WelcomeView } from './WelcomeView'
import { StatisticsView } from './StatisticsView'

type RouteName =
  | 'welcome'
  | 'home'
  | 'game'
  | 'history'
  | 'folders'
  | 'statistics'
  | 'account'
  | 'leaderboard'
  | 'learn'
  | 'more'
  | 'settings'
  | 'backup'
  | 'about'

@Entry
@Component
struct Index {
  @StorageProp('winWidth') @Watch('publishLive') winWidth: number = 390
  @StorageProp('winHeight') @Watch('publishLive') winHeight: number = 844
  @StorageProp('insetTop') @Watch('publishLive') insetTop: number = 38
  @StorageProp('insetBottom') @Watch('publishLive') insetBottom: number = 24
  @StorageProp('insetLeft') @Watch('publishLive') insetLeft: number = 0
  @StorageProp('insetRight') @Watch('publishLive') insetRight: number = 0
  @StorageProp('hingeX') @Watch('publishLive') hingeX: number = 0
  @StorageProp('hingeY') @Watch('publishLive') hingeY: number = 0
  @StorageProp('hingeWidth') @Watch('publishLive') hingeWidth: number = 0
  @StorageProp('hingeHeight') @Watch('publishLive') hingeHeight: number = 0
  @StorageProp('isFolded') @Watch('publishLive') isFolded: boolean = false
  @StorageProp('isHalfFolded') @Watch('publishLive') isHalfFolded: boolean = false
  @StorageProp('systemDark') @Watch('publishLive') systemDark: boolean = false
  @StorageProp('systemIsZh') @Watch('publishLive') systemIsZh: boolean = true
  @StorageProp('pendingOidcSeq') @Watch('onPendingOidcChange') pendingOidcSeq: number = 0
  @StorageProp('pendingImportSeq') @Watch('onPendingImportChange') pendingImportSeq: number = 0
  @StorageProp('appBackgroundSeq') @Watch('onAppBackground') appBackgroundSeq: number = 0
  @StorageProp('appForegroundSeq') @Watch('onAppForeground') appForegroundSeq: number = 0
  @StorageLink('crashLog') crashLog: string = ''

  @State private ready: boolean = false
  @State private theme: ThemePalette = sharedUi.palette
  @State @Watch('publishLive') private routeStack: RouteName[] = ['home']
  @State @Watch('publishLive') private dataVersion: number = 0
  @State private gameState: ActiveGameState | null = null
  @State @Watch('publishLive') private gameStateVersion: number = 0
  @State private generating: boolean = false
  @State private importToken: number = 0
  @State private toastMessage: string = ''
  @State private settingsInitialCat: string = ''
  @State private settingsFromGame: boolean = false
  @State private historyInitialUid: number = -1
  @State private leaderboardInitialTab: number = 0

  private services: AppServices | null = null
  private unsubRepo: (() => void) | null = null
  private gameTimerId: number = -1
  private toastTimerId: number = -1

  aboutToAppear(): void {
    const ctx = this.getUIContext().getHostContext() as common.UIAbilityContext
    this.services = getAppServices(ctx)
    this.services!.repo.init().then(() => {
      if (!this.services) return
      this.unsubRepo = this.services!.repo.subscribe(() => {
        this.dataVersion++
      })
      if (this.services!.repo.settings.firstLaunch) {
        this.routeStack = ['welcome']
      } else {
        this.routeStack = ['home']
      }
      this.ready = true
      this.dataVersion++
      this.onPendingOidcChange()
      this.onPendingImportChange()
    })
  }

  aboutToDisappear(): void {
    this.stopGameTimer()
    if (this.unsubRepo) {
      this.unsubRepo()
      this.unsubRepo = null
    }
    if (this.toastTimerId >= 0) {
      clearTimeout(this.toastTimerId)
      this.toastTimerId = -1
    }
  }

  private hasTabs(): boolean {
    return this.routeStack.length === 1 && MAIN_TABS.includes(this.currentRoute() as MainTab)
  }

  private selectTab(tab: MainTab): void {
    if (this.generating || consumeBack(this.currentRoute(), true)) return
    if (tab !== this.currentRoute()) {
      this.routeStack = [tab]
    }
  }

  onBackPress(): boolean {
    if (consumeBack(this.currentRoute())) return true
    if (this.hasTabs() && this.currentRoute() !== 'home') {
      this.selectTab('home')
      return true
    }
    if (this.routeStack.length > 1) {
      this.popRoute()
      return true
    }
    return false
  }

  private currentRoute(): RouteName {
    return this.routeStack.length > 0 ? this.routeStack[this.routeStack.length - 1] : 'home'
  }

  private syncKeepScreenOn(): void {
    const active = this.services !== null && this.currentRoute() === 'game' && this.services!.repo.settings.keepScreenOn
    applyWindowKeepScreenOn(active)
  }

  private onAppBackground(): void {
    if (!this.ready || !this.gameState) return
    if (this.currentRoute() === 'game' && !this.gameState.won && !this.gameState.giveUp) {
      const next = cloneState(this.gameState)
      next.paused = true
      this.gameState = next
      this.gameStateVersion++
      this.stopGameTimer()
      this.persistActiveGame()
    }
    applyWindowKeepScreenOn(false)
  }

  private onAppForeground(): void {
    if (!this.ready) return
    this.dataVersion++
    if (this.currentRoute() === 'game' && this.gameState) {
      this.startGameTimer()
    }
    this.syncKeepScreenOn()
  }

  private pushRoute(route: RouteName): void {
    if (this.currentRoute() === route) return
    if (this.hasTabs() && MAIN_TABS.includes(route as MainTab)) {
      this.selectTab(route as MainTab)
      return
    }
    if (this.currentRoute() === 'game' && route !== 'game') {
      this.stopGameTimer()
    }
    this.routeStack = this.routeStack.concat([route])
    this.syncKeepScreenOn()
  }

  private popRoute(): void {
    if (this.currentRoute() === 'game') {
      this.stopGameTimer()
      this.persistActiveGame()
    }
    if (this.routeStack.length > 1) {
      this.routeStack = this.routeStack.slice(0, this.routeStack.length - 1)
    }
    if (this.currentRoute() === 'game' && this.gameState) {
      this.refreshGameErrors()
      this.startGameTimer()
    }
    this.syncKeepScreenOn()
  }

  private publishLive(): void {
    if (!this.services) return
    const repo = this.services!.repo
    sharedUi.game = this.gameState
    sharedUi.settings = repo.settings
    sharedUi.layout = this.currentLayout()
    const palette = this.currentPalette()
    if (palette.primary !== this.theme.primary || palette.surface !== this.theme.surface ||
      palette.background !== this.theme.background || palette.secondary !== this.theme.secondary) {
      this.theme = palette
    }
    sharedUi.palette = palette
    sharedUi.cloudState = repo.cloudState
    // Route changes always publish a fresh snapshot. Avoid sorting the whole
    // history and rebuilding off-screen lists on each timer or game tick.
    const route = this.currentRoute()
    if (route === 'history') {
      sharedUi.historyItems = repo.getAllHistoryGames()
    } else if (route === 'folders') {
      sharedUi.folders = repo.folders.slice()
      sharedUi.recentFolderGames = repo.getRecentPlayableGames(10, true)
    } else if (route === 'statistics') {
      sharedUi.boards = repo.boards.slice()
      sharedUi.savedGames = repo.savedGames.slice()
      sharedUi.records = repo.records.slice()
    } else if (route === 'home') {
      sharedUi.activeGame = repo.getActiveLobbyGame()
      sharedUi.recentGames = repo.getRecentPlayableGames(5, false)
      const overall = computeStatistics(repo.boards, repo.savedGames, repo.records,
        GameType.Unspecified, GameDifficulty.Unspecified)
      sharedUi.gamesCompleted = overall.gamesCompleted
      sharedUi.currentStreak = overall.currentStreak
    } else if (route === 'game' && this.gameState &&
      (this.gameState.won || this.gameState.giveUp || (this.gameState.completed && !this.gameState.canContinue))) {
      const scoped = computeStatistics(repo.boards, repo.savedGames, repo.records,
        this.gameState.type, this.gameState.difficulty)
      sharedUi.bestTimeSec = scoped.bestTimeSec
      sharedUi.avgTimeSec = scoped.averageTimeSec
    }
    bumpUiTick()
  }

  private refreshGameErrors(): void {
    if (!this.gameState || !this.services) return
    const next = cloneState(this.gameState)
    recomputeErrors(
      next.grid,
      next.solvedValues,
      next.size,
      next.sectionHeight,
      next.sectionWidth,
      next.cages,
      this.services!.repo.settings.mistakesMethod
    )
    this.gameState = next
    this.gameStateVersion++
  }

  private showToast(msg: string): void {
    this.toastMessage = msg
    if (this.toastTimerId >= 0) clearTimeout(this.toastTimerId)
    this.toastTimerId = setTimeout(() => {
      this.toastMessage = ''
      this.toastTimerId = -1
    }, 2800)
  }

  private resolvedLang(): ResolvedLang {
    const code = this.services && this.dataVersion > 0 ? this.services!.repo.settings.language : 'system'
    return resolveLang(code, this.systemIsZh)
  }

  private currentPalette(): ThemePalette {
    return buildThemePalette(this.services!.repo.settings, this.systemDark)
  }

  private currentLayout(): AdaptiveLayoutPlan {
    const hinge = new HingeGeometry()
    hinge.x = this.hingeX
    hinge.y = this.hingeY
    hinge.width = this.hingeWidth
    hinge.height = this.hingeHeight
    const metrics: ViewportMetrics = {
      width: this.winWidth,
      height: this.winHeight,
      insetTop: this.insetTop,
      insetBottom: this.insetBottom,
      insetLeft: this.insetLeft,
      insetRight: this.insetRight,
      hinge,
      isFolded: this.isFolded,
      isHalfFolded: this.isHalfFolded
    }
    const gridSize = this.gameState ? this.gameState.size : 9
    return computeAdaptiveLayout(metrics, gridSize, this.hasTabs())
  }

  private startGameTimer(): void {
    this.stopGameTimer()
    this.gameTimerId = setInterval(() => {
      const gs = this.gameState
      if (!gs || this.currentRoute() !== 'game') return
      if (gs.paused || gs.won || gs.giveUp || (gs.completed && !gs.canContinue)) return
      const next = cloneState(gs)
      next.timerSec = gs.timerSec + 1
      this.gameState = next
      this.gameStateVersion++
      if (next.timerSec % 3 === 0) {
        this.persistActiveGame()
      }
    }, 1000)
  }

  private stopGameTimer(): void {
    if (this.gameTimerId >= 0) {
      clearInterval(this.gameTimerId)
      this.gameTimerId = -1
    }
  }

  private persistActiveGame(): void {
    if (!this.services || !this.gameState) return
    const sg = toSavedGame(this.gameState)
    this.services!.repo.saveGameProgress(sg).catch(() => {})
  }

  private async openBoardByUid(uid: number): Promise<void> {
    if (!this.services) return
    const board = await this.services!.repo.ensureBoardSolved(uid)
    if (!board) return
    const saved = this.services!.repo.getSavedGameByUid(uid)
    this.gameState = createActiveGameState(board, saved, this.services!.repo.settings)
    this.gameStateVersion++
    this.pushRoute('game')
    this.startGameTimer()
  }

  private async startNewGame(type: GameType, diff: GameDifficulty): Promise<void> {
    if (!this.services || this.generating) return
    this.generating = true
    try {
      const board = await this.services!.repo.createNewGeneratedGame(type, diff, null)
      await this.openBoardByUid(board.uid)
    } catch {
      this.showToast(t('暂时无法打开棋盘，请重试', 'Could not open this puzzle. Try again.', this.resolvedLang()))
    } finally {
      this.generating = false
    }
  }

  private async openDailyChallenge(): Promise<void> {
    if (!this.services || this.generating) return
    this.generating = true
    try {
      const board = await this.services!.repo.getOrCreateDailyChallenge(todayIsoDate())
      await this.openBoardByUid(board.uid)
    } catch {
      this.showToast(t('暂时无法打开棋盘，请重试', 'Could not open this puzzle. Try again.', this.resolvedLang()))
    } finally {
      this.generating = false
    }
  }

  private async handleGameStateChange(next: ActiveGameState, result: GameMoveResult | null): Promise<void> {
    this.gameState = next
    this.gameStateVersion++
    if (!this.services) return

    if (result && result.effect !== 'none') {
      this.services.sound.play(result.effect, this.services!.repo.settings.soundEffectsEnabled)
    }

    const sg = toSavedGame(next)
    if (result && result.justWon) {
      const board = this.services!.repo.getBoardByUid(next.boardUid)
      if (board) {
        await this.services!.repo.recordGameWin(board, sg, next.hintsUsed)
        if (this.services!.cloud.isSignedIn()) {
          this.services!.cloud.syncNow(SyncStrategy.AUTO).catch(() => {})
        }
      }
    } else {
      await this.services!.repo.saveGameProgress(sg)
    }
  }

  private onPendingOidcChange(): void {
    if (!this.ready || !this.services) return
    const uri = AppStorage.get<string>('pendingOidcUri') ?? ''
    if (uri.length === 0) return
    AppStorage.setOrCreate('pendingOidcUri', '')
    const lang = this.resolvedLang()
    this.pushRoute('account')
    this.services!.cloud.handleOidcCallback(uri).then(async () => {
      this.dataVersion++
      this.showToast(t('Aimo 账号登录成功，正在同步…', 'Aimo sign-in succeeded, syncing…', lang))
      const out = await this.services!.cloud.syncNow(SyncStrategy.AUTO)
      this.dataVersion++
      if (out.kind === 'synced' || out.kind === 'restored') {
        this.showToast(t(`同步完成（v${out.revision}）`, `Synced (v${out.revision})`, lang))
      } else if (out.kind === 'conflict') {
        this.showToast(t(
          '云端存档与本机不一致，请在账号页选择保留哪一份',
          'Cloud save conflicts with this device. Choose which copy to keep.',
          lang
        ))
      } else if (out.kind === 'error') {
        this.showToast(out.message)
      }
    }).catch((err: Error) => {
      this.showToast(err.message || t('OIDC 登录失败', 'OIDC sign-in failed', lang))
    })
  }

  private onPendingImportChange(): void {
    if (!this.ready || !this.services) return
    const uri = AppStorage.get<string>('pendingImportUri') ?? ''
    if (uri.length === 0) return
    AppStorage.setOrCreate('pendingImportUri', '')
    readTextFromUri(uri).then((content: string | null) => {
      if (content && content.length > 0) {
        sharedUi.importText = content
        sharedUi.importToken += 1
        this.importToken = sharedUi.importToken
        if (this.currentRoute() !== 'folders') this.pushRoute('folders')
      }
    })
  }

  @Builder
  private currentPage() {
    if (this.currentRoute() === 'welcome') {
      WelcomeView({
        lang: this.resolvedLang(),
        layout: this.currentLayout(),
        palette: this.currentPalette(),
        onStart: () => {
          this.services!.repo.updateSettings((s: AppSettings) => { s.firstLaunch = false })
          this.routeStack = ['home']
        },
        onOpenLanguage: () => {
          this.settingsInitialCat = 'language'
          this.settingsFromGame = false
          this.pushRoute('settings')
        },
        onOpenBackup: () => { this.pushRoute('backup') },
        onOpenSettings: () => {
          this.settingsInitialCat = ''
          this.settingsFromGame = false
          this.pushRoute('settings')
        }
      })
    } else if (this.currentRoute() === 'home') {
      HomeView({
        lang: this.resolvedLang(),
        completedCount: sharedUi.gamesCompleted,
        currentStreak: sharedUi.currentStreak,
        dailyStreak: this.services!.repo.getDailyStreak(),
        dailyCompleted: this.services!.repo.isDailyCompleted(),
        dailyInProgressPct: ((): number => {
          const entry = this.services!.repo.settings.dailyChallengeEntry
          if (!entry || entry.dateIso !== todayIsoDate()) return -1
          const sg = this.services!.repo.getSavedGameByUid(entry.boardUid)
          if (!sg || sg.completed || sg.giveUp) return -1
          return Math.round(boardStringProgressRatio(sg.currentBoard) * 100)
        })(),
        dailyGaveUp: ((): boolean => {
          const entry = this.services!.repo.settings.dailyChallengeEntry
          if (!entry || entry.dateIso !== todayIsoDate()) return false
          const sg = this.services!.repo.getSavedGameByUid(entry.boardUid)
          return Boolean(sg && sg.giveUp)
        })(),
        selectedDifficulty: this.services!.repo.settings.saveLastSelectedDifficultyType ?
          this.services!.repo.settings.lastSelectedDifficulty : GameDifficulty.Moderate,
        selectedType: this.services!.repo.settings.saveLastSelectedDifficultyType ?
          this.services!.repo.settings.lastSelectedType : GameType.Default9x9,
        isSignedIn: this.services!.cloud.isSignedIn(),
        userDisplayName: this.services!.repo.cloudState.user?.displayName ?? '',
        userAvatarSeed: this.services!.repo.cloudState.user?.avatarSeed ?? 0,
        pendingScoreCount: this.services!.repo.cloudState.pendingScores.length,
        generating: this.generating,
        revision: this.dataVersion,
        activeGame: sharedUi.activeGame,
        recentGames: sharedUi.recentGames,
        layout: this.currentLayout(),
        palette: this.currentPalette(),
        onSelectMode: (gt: GameType, diff: GameDifficulty) => {
          if (!this.services!.repo.settings.saveLastSelectedDifficultyType) return
          this.services!.repo.updateSettings((s: AppSettings) => {
            s.lastSelectedType = gt
            s.lastSelectedDifficulty = diff
          })
        },
        onStartNewGame: (gt: GameType, diff: GameDifficulty) => { this.startNewGame(gt, diff) },
        onContinueGame: (uid: number) => { this.openBoardByUid(uid) },
        onOpenDaily: () => { this.openDailyChallenge() },
        onOpenDailyLeaderboard: () => {
          this.leaderboardInitialTab = 0
          this.pushRoute('leaderboard')
        },
        onOpenStatistics: () => { this.pushRoute('statistics') },
        onOpenLeaderboard: () => {
          this.leaderboardInitialTab = 0
          this.pushRoute('leaderboard')
        },
        onOpenHistory: () => {
          this.historyInitialUid = -1
          this.pushRoute('history')
        },
        onOpenSettings: () => {
          this.settingsInitialCat = ''
          this.settingsFromGame = false
          this.pushRoute('settings')
        },
        onOpenAccount: () => { this.pushRoute('account') }
      })
    } else if (this.currentRoute() === 'game' && this.gameState) {
      GameView({
        lang: this.resolvedLang(),
        stateVersion: this.gameStateVersion,
        gameState: this.gameState,
        settings: this.services!.repo.settings,
        layout: this.currentLayout(),
        palette: this.currentPalette(),
        onStateChanged: (next: ActiveGameState, res: GameMoveResult | null) => {
          this.handleGameStateChange(next, res)
        },
        onBack: () => { this.popRoute() },
        onOpenSettings: (cat?: string) => {
          this.settingsInitialCat = cat ?? ''
          this.settingsFromGame = true
          this.pushRoute('settings')
        },
        onCopyBoardString: (boardText: string) => {
          copyToClipboard(boardText)
          this.showToast(t('已复制棋盘字符串', 'Board string copied', this.resolvedLang()))
        },
        onDismissFirstGame: () => {
          this.services!.repo.updateSettings((s: AppSettings) => { s.firstGame = false })
        },
        onStartNewGame: () => {
          const gt = this.gameState!.type
          const diff = this.gameState!.difficulty === GameDifficulty.Custom
            ? GameDifficulty.Moderate
            : this.gameState!.difficulty
          this.popRoute()
          this.startNewGame(gt, diff)
        }
      })
    } else if (this.currentRoute() === 'history') {
      HistoryView({
        lang: this.resolvedLang(),
        dateFormat: this.services!.repo.settings.dateFormat,
        initialSelectedUid: this.historyInitialUid,
        dataVersion: this.dataVersion,
        items: sharedUi.historyItems,
        layout: this.currentLayout(),
        palette: this.currentPalette(),
        onBack: () => { this.popRoute() },
        onContinueGame: (uid: number) => { this.openBoardByUid(uid) },
        onDeleteGame: (uid: number) => {
          this.services!.repo.deleteBoards([uid]).then(() => {
            this.showToast(t('已删除记录', 'Record deleted', this.resolvedLang()))
          }).catch(() => {
            this.showToast(t('删除失败，请重试', 'Could not delete the game. Try again.', this.resolvedLang()))
          })
        },
        onCopyString: (text: string) => {
          copyToClipboard(text)
          this.showToast(t('已复制到剪贴板', 'Copied to clipboard', this.resolvedLang()))
        }
      })
    } else if (this.currentRoute() === 'folders') {
      FoldersView({
        standalone: !this.hasTabs(),
        lang: this.resolvedLang(),
        dataVersion: this.dataVersion,
        importToken: this.importToken,
        folders: this.services!.repo.folders,
        recentFolderGames: sharedUi.recentFolderGames,
        getBoardsInFolder: (fid: number) => this.services!.repo.getBoardsInFolder(fid),
        countBoardsInFolder: (fid: number) => this.services!.repo.countBoardsInFolder(fid),
        layout: this.currentLayout(),
        palette: this.currentPalette(),
        onBack: () => { this.popRoute() },
        onCreateFolder: (name: string) => this.services!.repo.createFolder(name),
        onRenameFolder: (uid: number, name: string) => { this.services!.repo.renameFolder(uid, name) },
        onDeleteFolder: (uid: number) => { this.services!.repo.deleteFolder(uid) },
        onExportFolderSdm: (folderName: string, sdmText: string) => {
          const fileName = `${folderName}-${todayIsoDate()}.sdm`
          saveTextFile(this.services!.ctx, fileName, sdmText).then((ok: boolean) => {
            if (ok) this.showToast(t('已导出 .sdm 题库', 'Exported .sdm file', this.resolvedLang()))
          })
        },
        onPickImportFile: () => pickTextFile(this.services!.ctx),
        onBatchGenerate: async (folderUid: number, type: GameType, diff: GameDifficulty, count: number) => {
          sharedUi.batchDone = 0
          sharedUi.batchTotal = count
          bumpUiTick()
          const added = await this.services!.repo.generateBoardsInFolder(
            type,
            diff,
            folderUid,
            count,
            (done: number, total: number) => {
              sharedUi.batchDone = done
              sharedUi.batchTotal = total
              bumpUiTick()
            }
          )
          this.showToast(t(`已生成 ${added} 道题目`, `Generated ${added} puzzles`, this.resolvedLang()))
        },
        onSaveCustomBoard: async (init: string, sol: string, type: GameType, diff: GameDifficulty, fid: number, editUid: number) => {
          await this.services!.repo.saveCustomBoard(init, sol, type, diff, fid, editUid)
        },
        onImportBoards: async (boards: string[], diff: GameDifficulty, fid: number) => {
          const added = await this.services!.repo.importBoardsToFolder(boards, diff, fid)
          this.showToast(t(`已导入 ${added} 道题目`, `Imported ${added} puzzles`, this.resolvedLang()))
        },
        onPlayBoard: (uid: number) => { this.openBoardByUid(uid) },
        onDeleteBoards: (uids: number[]) => { this.services!.repo.deleteBoards(uids) },
        onMoveBoards: (uids: number[], target: number) => { this.services!.repo.moveBoardsToFolder(uids, target) },
        onNotify: (msg: string) => { this.showToast(msg) }
      })
    } else if (this.currentRoute() === 'statistics') {
      StatisticsView({
        lang: this.resolvedLang(),
        dateFormat: this.services!.repo.settings.dateFormat,
        showStatsTip: this.services!.repo.settings.showStatsTip,
        showStreakTip: this.services!.repo.settings.showStreakTip,
        dataVersion: this.dataVersion,
        boards: this.services!.repo.boards,
        savedGames: this.services!.repo.savedGames,
        records: this.services!.repo.records,
        layout: this.currentLayout(),
        palette: this.currentPalette(),
        onBack: () => { this.popRoute() },
        onOpenHistory: () => {
          this.historyInitialUid = -1
          this.pushRoute('history')
        },
        onOpenSavedGame: (uid: number) => {
          this.historyInitialUid = uid
          this.pushRoute('history')
        },
        onDeleteRecord: (uid: number) => { this.services!.repo.deleteRecord(uid) },
        onDismissStatsTip: () => {
          this.services!.repo.updateSettings((s: AppSettings) => { s.showStatsTip = false })
        },
        onDismissStreakTip: () => {
          this.services!.repo.updateSettings((s: AppSettings) => { s.showStreakTip = false })
        }
      })
    } else if (this.currentRoute() === 'account') {
      AccountView({
        lang: this.resolvedLang(),
        dataVersion: this.dataVersion,
        cloudService: this.services!.cloud,
        layout: this.currentLayout(),
        palette: this.currentPalette(),
        onBack: () => { this.popRoute() },
        onOpenBrowser: (url: string) => {
          openExternalUrl(this.services!.ctx, url).catch(() => {
            this.services!.cloud.clearPendingOidc().catch(() => {})
            this.showToast(t('无法打开系统浏览器', 'Failed to open browser', this.resolvedLang()))
          })
        },
        onNotify: (msg: string) => { this.showToast(msg) },
        onStateRefreshed: () => { this.dataVersion++ }
      })
    } else if (this.currentRoute() === 'leaderboard') {
      LeaderboardView({
        lang: this.resolvedLang(),
        initialTab: this.leaderboardInitialTab,
        isSignedIn: this.services!.cloud.isSignedIn(),
        cloudService: this.services!.cloud,
        layout: this.currentLayout(),
        palette: this.currentPalette(),
        onBack: () => { this.popRoute() },
        onOpenAccount: () => { this.pushRoute('account') }
      })
    } else if (this.currentRoute() === 'learn') {
      LearnView({
        lang: this.resolvedLang(),
        layout: this.currentLayout(),
        palette: this.currentPalette(),
        onBack: () => { this.popRoute() }
      })
    } else if (this.currentRoute() === 'more') {
      MoreView({
        lang: this.resolvedLang(),
        layout: this.currentLayout(),
        palette: this.currentPalette(),
        onOpenSettings: () => {
          this.settingsInitialCat = ''
          this.settingsFromGame = false
          this.pushRoute('settings')
        },
        onOpenBackup: () => { this.pushRoute('backup') },
        onOpenAccount: () => { this.pushRoute('account') },
        onOpenHistory: () => {
          this.historyInitialUid = -1
          this.pushRoute('history')
        },
        onOpenLeaderboard: () => {
          this.leaderboardInitialTab = 0
          this.pushRoute('leaderboard')
        },
        onOpenAbout: () => { this.pushRoute('about') }
      })
    } else if (this.currentRoute() === 'settings') {
      SettingsView({
        lang: this.resolvedLang(),
        initialCategory: this.settingsInitialCat,
        launchedFromGame: this.settingsFromGame,
        settingsVersion: this.dataVersion,
        layout: this.currentLayout(),
        palette: this.currentPalette(),
        onBack: () => { this.popRoute() },
        onUpdateSettings: (mutator: (s: AppSettings) => void) => {
          this.services!.repo.updateSettings(mutator).then(() => {
            this.syncKeepScreenOn()
            if (this.gameState) this.refreshGameErrors()
          })
        },
        onClearAllStats: () => {
          this.services!.repo.clearAllData().then(() => {
            this.showToast(t('本地数据已清空', 'Local data cleared', this.resolvedLang()))
          })
        },
        onNotify: (msg: string) => { this.showToast(msg) }
      })
    } else if (this.currentRoute() === 'backup') {
      BackupView({
        lang: this.resolvedLang(),
        lastBackupAt: this.services!.repo.settings.lastLocalBackupAt,
        dateFormat: this.services!.repo.settings.dateFormat,
        layout: this.currentLayout(),
        palette: this.currentPalette(),
        onBack: () => { this.popRoute() },
        onExportBackup: async (includeSettings: boolean) => {
          const json = buildLocalBackupJson(
            this.services!.repo.boards,
            this.services!.repo.savedGames,
            this.services!.repo.records,
            this.services!.repo.folders,
            includeSettings ? this.services!.repo.settings : null
          )
          const ok = await saveTextFile(this.services!.ctx, `LibreSudoku-Backup-${todayIsoDate()}.json`, json)
          if (ok) {
            await this.services!.repo.updateSettings((s: AppSettings) => {
              s.lastLocalBackupAt = Math.floor(Date.now() / 1000)
            })
            this.showToast(t('备份已保存', 'Backup saved', this.resolvedLang()))
          }
        },
        onRestoreBackup: async (restoreSettings: boolean): Promise<string | null> => {
          const text = await pickTextFile(this.services!.ctx)
          if (!text) return null
          const parsed = parseLocalBackupJson(text)
          if (!parsed) {
            return t('无效的备份文件格式（JSON 解析失败或缺少关键字段）', 'Invalid backup JSON format or missing required tables', this.resolvedLang())
          }
          await this.services!.repo.applyRestoredPayload(
            {
              boards: parsed.boards,
              savedGames: parsed.savedGames,
              records: parsed.records,
              folders: parsed.folders,
              dailyChallengeEntry: this.services!.repo.settings.dailyChallengeEntry,
              dailyCompletedDates: this.services!.repo.settings.dailyCompletedDates
            },
            restoreSettings ? parsed.settings : null
          )
          this.showToast(t('备份恢复成功', 'Backup restored', this.resolvedLang()))
          return null
        },
        onCopyError: (text: string) => {
          copyToClipboard(text)
          this.showToast(t('错误信息已复制', 'Error details copied', this.resolvedLang()))
        }
      })
    } else if (this.currentRoute() === 'about') {
      AboutView({
        lang: this.resolvedLang(),
        layout: this.currentLayout(),
        palette: this.currentPalette(),
        onBack: () => { this.popRoute() },
        onOpenUrl: (url: string) => { openExternalUrl(this.services!.ctx, url).catch(() => {}) }
      })
    }
  }

  @Builder
  private mainTabs(vertical: boolean) {
    PrimaryTabs({
      active: this.currentRoute(),
      vertical: vertical,
      palette: this.theme,
      lang: this.resolvedLang(),
      onSelect: (tab: MainTab) => { this.selectTab(tab) }
    })
  }

  build() {
    if (!this.ready || !this.services) {
      Column() {
        LoadingProgress().width(42).height(42)
      }
      .width('100%')
      .height('100%')
      .justifyContent(FlexAlign.Center)
      .backgroundColor(this.systemDark ? '#101113' : '#F3F4F6')
    } else {
      Stack({ alignContent: Alignment.Bottom }) {
        Row() {
          if (this.hasTabs() && this.currentLayout().useSideTabs) {
            this.mainTabs(true)
          }
          Column() {
            Column() {
              this.currentPage()
            }
            .width('100%').layoutWeight(1)
            if (this.hasTabs() && !this.currentLayout().useSideTabs) {
              this.mainTabs(false)
            }
          }
          .layoutWeight(1).height('100%')
        }
        .width('100%')
        .height('100%')
        .padding({
          top: this.insetTop,
          bottom: this.insetBottom,
          left: this.insetLeft,
          right: this.insetRight
        })
        .backgroundColor(this.theme.background)
        .expandSafeArea([SafeAreaType.SYSTEM], [SafeAreaEdge.TOP, SafeAreaEdge.BOTTOM])

        if (this.hasTabs() && !this.currentLayout().useSideTabs && this.insetBottom > 0) {
          Row().width('100%').height(this.insetBottom).backgroundColor(this.theme.surfaceCard)
            .hitTestBehavior(HitTestMode.None)
        }

        if (this.crashLog.length > 0) {
          Stack({ alignContent: Alignment.Center }) {
            Column().width('100%').height('100%').backgroundColor(this.theme.strongDialogMask)
            Column({ space: 12 }) {
              Text(t('捕获到运行异常', 'Unexpected Error Caught', this.resolvedLang()))
                .fontSize(18).fontWeight(FontWeight.Bold).fontColor(this.currentPalette().error)
              Scroll() {
                Text(this.crashLog)
                  .fontSize(11).fontColor(this.currentPalette().onSurfaceMuted).width('100%')
              }
              .width('100%').constraintSize({ maxHeight: 220 })
              .padding(10).backgroundColor(this.currentPalette().surfaceLow).borderRadius(10)
              Row({ space: 8 }) {
                Button(t('复制堆栈', 'Copy Log', this.resolvedLang()))
                  .layoutWeight(1).height(40).fontColor(this.currentPalette().onSurface).backgroundColor(this.currentPalette().surfaceLow).borderRadius(10)
                  .onClick(() => {
                    copyToClipboard(this.crashLog)
                    this.showToast(t('崩溃日志已复制', 'Crash log copied', this.resolvedLang()))
                  })
                Button(t('提交反馈', 'Report', this.resolvedLang()))
                  .layoutWeight(1).height(40).fontColor(this.currentPalette().onPrimaryContainer).backgroundColor(this.currentPalette().primaryContainer).borderRadius(10)
                  .onClick(() => {
                    openExternalUrl(this.services!.ctx, 'https://github.com/ximing/LibreSudoku/issues/new').catch(() => {})
                  })
              }.width('100%')
              Button(t('恢复应用', 'Recover', this.resolvedLang()))
                .width('100%').height(42).fontColor(this.currentPalette().onPrimary).backgroundColor(this.currentPalette().primary).borderRadius(10)
                .onClick(() => {
                  this.crashLog = ''
                  this.routeStack = ['home']
                })
            }
            .width('88%').constraintSize({ maxWidth: 440 }).padding(20)
            .backgroundColor(this.currentPalette().surfaceCard).borderRadius(16)
          }
          .width('100%').height('100%')
        }

        if (this.toastMessage.length > 0) {
          Text(this.toastMessage)
            .fontSize(13)
            .fontWeight(FontWeight.Medium)
            .fontColor(this.currentPalette().onPrimary)
            .padding({ left: 16, right: 16, top: 10, bottom: 10 })
            .margin({ bottom: Math.max(24, this.insetBottom + 12) })
            .backgroundColor(this.currentPalette().primary)
            .borderRadius(999)
            .shadow({ radius: 12, color: '#33000000', offsetY: 4 })
        }
      }
      .width('100%')
      .height('100%')
    }
  }
}
