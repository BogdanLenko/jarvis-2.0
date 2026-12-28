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
    const tg = (window as unknown as { Telegram?: { WebApp?: { ready?: () => void; expand?: () => void } } }).Telegram?.WebApp
    tg?.ready?.()
    tg?.expand?.()
  }, [theme, language])

  useEffect(() => {
    void checkAuth()
    const onUnauthorized = (): void => { setAuthMode(null) }
    window.addEventListener('jarvis:unauthorized', onUnauthorized)
    return () => window.removeEventListener('jarvis:unauthorized', onUnauthorized)
  }, [checkAuth, setAuthMode])

  if (isChecking) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-bg text-sm text-ink-muted">
        {t('common.loading')}
      </div>
    )
  }

  if (!authMode) {
    return <LoginView webLoginEnabled={webLoginEnabled} onAuthenticated={() => { setAuthMode('session') }} />
  }

  return <WorkspaceShell />
}
