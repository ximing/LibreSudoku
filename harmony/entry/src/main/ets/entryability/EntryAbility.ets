import { Configuration, ConfigurationConstant, errorManager, UIAbility, Want } from '@kit.AbilityKit'
import { display, KeyboardAvoidMode, window } from '@kit.ArkUI'
import { DisplayRect, projectHinge } from '../core/Viewport'
import { getAppServices, releaseAppSounds } from '../data/HarmonyPersistence'

let activeMainWindow: window.Window | null = null

export function applyWindowKeepScreenOn(enabled: boolean): void {
  if (!activeMainWindow) return
  try {
    activeMainWindow.setWindowKeepScreenOn(enabled).catch(() => {})
  } catch {
    // Ignore when window is tearing down
  }
}

export default class EntryAbility extends UIAbility {
  private mainWin: window.Window | null = null
  private errorObserverId: number = -1

  onCreate(want: Want): void {
    this.registerCrashObserver()
    this.syncSystemConfig(this.context.config)
    this.handleWant(want)
  }

  onDestroy(): void {
    releaseAppSounds()
    if (this.errorObserverId >= 0) {
      try {
        errorManager.off('error', this.errorObserverId)
      } catch {
        // ignore
      }
      this.errorObserverId = -1
    }
  }

  private registerCrashObserver(): void {
    if (this.errorObserverId >= 0) return
    try {
      const observer: errorManager.ErrorObserver = {
        onUnhandledException: (errMsg: string): void => {
          AppStorage.setOrCreate('crashLog', errMsg)
        },
        onException: (errObj: Error): void => {
          const detail = `${errObj.name}: ${errObj.message}\n${errObj.stack ?? ''}`
          AppStorage.setOrCreate('crashLog', detail)
        }
      }
      this.errorObserverId = errorManager.on('error', observer)
    } catch {
      // Optional on restricted runtimes
    }
  }

  onNewWant(want: Want): void {
    this.handleWant(want)
  }

  onForeground(): void {
    AppStorage.setOrCreate('appForegroundSeq', Date.now())
  }

  onBackground(): void {
    AppStorage.setOrCreate('appBackgroundSeq', Date.now())
  }

  private syncSystemConfig(config: Configuration): void {
    const isDark = config.colorMode === ConfigurationConstant.ColorMode.COLOR_MODE_DARK
    AppStorage.setOrCreate('systemDark', isDark)
    const lang = (config.language ?? 'zh').toLowerCase()
    AppStorage.setOrCreate('systemIsZh', lang.startsWith('zh') || lang.length === 0)
  }

  private handleWant(want: Want): void {
    const uri = want.uri ?? ''
    if (uri.startsWith('libresudoku://oidc/callback')) {
      AppStorage.setOrCreate('pendingOidcUri', uri)
      AppStorage.setOrCreate('pendingOidcSeq', Date.now())
      return
    }
    if (want.action === 'ohos.want.action.viewData' && uri.length > 0) {
      AppStorage.setOrCreate('pendingImportUri', uri)
      AppStorage.setOrCreate('pendingImportSeq', Date.now())
    }
  }

  onConfigurationUpdate(newConfig: Configuration): void {
    this.syncSystemConfig(newConfig)
    this.measureWindow()
  }

  private measureWindow = (): void => {
    const win = this.mainWin
    if (!win) return
    try {
      const props = win.getWindowProperties()
      const density = win.getUIContext().vp2px(1) || 1
      const bounds = props.windowRect

      let left = 0
      let top = 0
      let right = 0
      let bottom = 0
      const avoidTypes: window.AvoidAreaType[] = [
        window.AvoidAreaType.TYPE_SYSTEM,
        window.AvoidAreaType.TYPE_CUTOUT,
        window.AvoidAreaType.TYPE_NAVIGATION_INDICATOR
      ]
      for (let i = 0; i < avoidTypes.length; i++) {
        try {
          const area = win.getWindowAvoidArea(avoidTypes[i])
          left = Math.max(left, area.leftRect.width)
          right = Math.max(right, area.rightRect.width)
          top = Math.max(top, area.topRect.height)
          bottom = Math.max(bottom, area.bottomRect.height)
        } catch {
          // Optional on external displays
        }
      }

      const creases: DisplayRect[] = []
      let isFolded = false
      let isHalfFolded = false
      try {
        if (display.isFoldable()) {
          const status = display.getFoldStatus()
          isFolded = status === display.FoldStatus.FOLD_STATUS_FOLDED
          isHalfFolded = status === display.FoldStatus.FOLD_STATUS_HALF_FOLDED
          if (!isFolded) {
            const region = this.readCreaseRegion()
            const winId = props.displayId ?? 0
            const regionId = region.displayId ?? 0
            const sameDisplay = winId <= 0 || regionId <= 0 || winId === regionId
            if (sameDisplay) {
              for (let i = 0; i < region.creaseRects.length; i++) {
                const r = region.creaseRects[i]
                creases.push({ left: r.left, top: r.top, width: r.width, height: r.height })
              }
            }
          }
        }
      } catch {
        // Fallback cleanly on non-foldable devices
      }

      const content: DisplayRect = {
        left: bounds.left + left,
        top: bounds.top + top,
        width: bounds.width - left - right,
        height: bounds.height - top - bottom
      }
      const hinge = projectHinge(content, creases, density)

      AppStorage.setOrCreate('winWidth', bounds.width / density)
      AppStorage.setOrCreate('winHeight', bounds.height / density)
      AppStorage.setOrCreate('insetLeft', left / density)
      AppStorage.setOrCreate('insetRight', right / density)
      AppStorage.setOrCreate('insetTop', top / density)
      AppStorage.setOrCreate('insetBottom', bottom / density)
      AppStorage.setOrCreate('hingeX', hinge.x)
      AppStorage.setOrCreate('hingeY', hinge.y)
      AppStorage.setOrCreate('hingeWidth', hinge.width)
      AppStorage.setOrCreate('hingeHeight', hinge.height)
      AppStorage.setOrCreate('isFolded', isFolded)
      AppStorage.setOrCreate('isHalfFolded', isHalfFolded)
    } catch {
      // Ignore transient window teardown races
    }
  }

  private readCreaseRegion(): display.FoldCreaseRegion {
    return display.getCurrentFoldCreaseRegion()
  }

  async onWindowStageCreate(windowStage: window.WindowStage): Promise<void> {
    try {
      const win = windowStage.getMainWindowSync()
      this.mainWin = win
      activeMainWindow = win
      await win.setWindowLayoutFullScreen(true).catch(() => {})
      AppStorage.setOrCreate('mainWindowReady', true)
      this.measureWindow()

      const services = getAppServices(this.context)
      await services.repo.init()
      services.sound.init().catch(() => {})

      await windowStage.loadContent('pages/Index')
      this.measureWindow()

      try {
        win.on('windowRectChange', this.measureWindow)
        win.on('avoidAreaChange', this.measureWindow)
        win.getUIContext().setKeyboardAvoidMode(KeyboardAvoidMode.RESIZE_WITH_CARET)
        if (display.isFoldable()) {
          display.on('foldStatusChange', this.measureWindow)
          display.on('foldDisplayModeChange', this.measureWindow)
        }
      } catch {
        // Page-level area callbacks remain active
      }
    } catch {
      await windowStage.loadContent('pages/Index').catch(() => {})
    }
  }

  onWindowStageDestroy(): void {
    releaseAppSounds()
    const win = this.mainWin
    this.mainWin = null
    activeMainWindow = null
    try {
      if (display.isFoldable()) {
        display.off('foldStatusChange', this.measureWindow)
        display.off('foldDisplayModeChange', this.measureWindow)
      }
      if (win) {
        win.off('windowRectChange', this.measureWindow)
        win.off('avoidAreaChange', this.measureWindow)
      }
    } catch {
      // Ignore teardown errors
    }
  }
}
