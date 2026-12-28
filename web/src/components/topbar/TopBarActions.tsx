import type { FC } from 'react'
import { FolderOpen, LayoutDashboard, LogOut, Settings } from 'lucide-react'
import { apiClient, cn, useT } from '@/lib'
import { useWorkspaceStore, WorkspaceTabEnum } from '@/store'

export const TopBarActions: FC = () => {
  const activeTab = useWorkspaceStore((state) => state.activeTab)
  const authMode = useWorkspaceStore((state) => state.authMode)
  const setAuthMode = useWorkspaceStore((state) => state.setAuthMode)
  const setActiveTab = useWorkspaceStore((state) => state.setActiveTab)
  const setFilesOpen = useWorkspaceStore((state) => state.setFilesOpen)
  const openPrefsAt = useWorkspaceStore((state) => state.openPrefsAt)
  const { t } = useT()
  const isDashboard = activeTab === WorkspaceTabEnum.Dashboard

  const handleLogout = async (): Promise<void> => {
    try { await apiClient.post('/api/auth/logout', {}) } catch { /* clear local state anyway */ }
    setAuthMode(null)
  }

  return (
    <div className="flex shrink-0 items-center gap-2">
      <button
        type="button"
        onClick={() => setFilesOpen(true)}
        className="inline-flex h-10 items-center gap-2 rounded-full border border-hairline bg-surface px-4 text-sm font-medium text-ink shadow-soft transition-transform duration-150 hover:border-hairline-strong active:scale-95"
      >
        <FolderOpen size={16} className="text-slate" aria-hidden="true" />
        <span className="hidden sm:inline">{t('nav.files')}</span>
      </button>
      <button
        type="button"
        onClick={() => setActiveTab(isDashboard ? WorkspaceTabEnum.Lab : WorkspaceTabEnum.Dashboard)}
        aria-label={t('nav.dashboard')}
        aria-current={isDashboard ? 'page' : undefined}
        className={cn(
          'flex h-10 w-10 items-center justify-center rounded-full border shadow-soft transition-transform duration-150 active:scale-95',
          isDashboard
            ? 'border-slate bg-slate-soft text-slate'
            : 'border-hairline bg-surface text-ink-secondary hover:border-hairline-strong hover:text-ink',
        )}
      >
        <LayoutDashboard size={16} aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={() => openPrefsAt('general')}
        aria-label={t('nav.settings')}
        className="flex h-10 w-10 items-center justify-center rounded-full border border-hairline bg-surface text-ink-secondary shadow-soft transition-transform duration-150 hover:border-hairline-strong hover:text-ink active:scale-95"
      >
        <Settings size={16} aria-hidden="true" />
      </button>
      {authMode === 'session' && (
        <button
          type="button"
          onClick={() => { void handleLogout() }}
          aria-label={t('auth.logout')}
          title={t('auth.logout')}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-hairline bg-surface text-ink-secondary shadow-soft transition-transform duration-150 hover:border-coral hover:text-coral active:scale-95"
        >
          <LogOut size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
