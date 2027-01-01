import { useCallback, useEffect, useState, type FC } from 'react'
import { LoginView } from '@/features/auth'
import { apiClient, useT } from '@/lib'
import { useWorkspaceStore, type TAuthMode } from '@/store'
import { WorkspaceShell } from '@/WorkspaceShell'

interface IAuthStatusResponse {
  authenticated: boolean
  mode: TAuthMode
  webLoginEnabled: boolean
}

export const App: FC = () => {
  const { t } = useT()
  const theme = useWorkspaceStore((state) => state.theme)
  const language = useWorkspaceStore((state) => state.language)
  const lowPowerMode = useWorkspaceStore((state) => state.lowPowerMode)
  const authMode = useWorkspaceStore((state) => state.authMode)
  const setAuthMode = useWorkspaceStore((state) => state.setAuthMode)
  const [isChecking, setIsChecking] = useState(true)
  const [webLoginEnabled, setWebLoginEnabled] = useState(false)

  const checkAuth = useCallback(async () => {
    try {
      const status = await apiClient.get<IAuthStatusResponse>('/api/auth/status')
      setWebLoginEnabled(status.webLoginEnabled)
      setAuthMode(status.authenticated ? status.mode : null)
    } catch {
      setAuthMode(null)
    } finally {
      setIsChecking(false)
    }
  }, [setAuthMode])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.documentElement.lang = language
    document.documentElement.dataset.lowPower = lowPowerMode ? 'true' : 'false'
  }, [theme, language, lowPowerMode])

  useEffect(() => {
    type TTgWebApp = {
      ready?: () => void
      expand?: () => void
      disableVerticalSwipes?: () => void
      isFullscreen?: boolean
      safeAreaInset?: { top?: number }
      contentSafeAreaInset?: { top?: number }
      onEvent?: (eventType: string, handler: () => void) => void
      offEvent?: (eventType: string, handler: () => void) => void
    }
    const tg = (window as unknown as { Telegram?: { WebApp?: TTgWebApp } }).Telegram?.WebApp
    tg?.ready?.()
    tg?.expand?.()
    tg?.disableVerticalSwipes?.()
    const syncSafeTop = (): void => {
      const top = (tg?.safeAreaInset?.top ?? 0) + (tg?.contentSafeAreaInset?.top ?? 0)
      const resolved = top > 0 ? top : tg?.isFullscreen ? 92 : 0
      document.documentElement.style.setProperty('--app-safe-top', `${Math.round(resolved)}px`)
    }
    syncSafeTop()
    const events = ['safeAreaChanged', 'contentSafeAreaChanged', 'fullscreenChanged', 'viewportChanged']
    for (const ev of events) tg?.onEvent?.(ev, syncSafeTop)
    return () => { for (const ev of events) tg?.offEvent?.(ev, syncSafeTop) }
  }, [])

  useEffect(() => {
    void checkAuth()
    const onUnauthorized = (): void => { setAuthMode(null) }
    window.addEventListener('jarvis:unauthorized', onUnauthorized)
    return () => window.removeEventListener('jarvis:unauthorized', onUnauthorized)
  }, [checkAuth, setAuthMode])

  if (isChecking) {
    return (
      <div className="safe-pt flex h-full w-full items-center justify-center bg-bg text-sm text-ink-muted">
        {t('common.loading')}
      </div>
    )
  }

  if (!authMode) {
    return <LoginView webLoginEnabled={webLoginEnabled} onAuthenticated={() => { setAuthMode('session') }} />
  }

  return <WorkspaceShell />
}
