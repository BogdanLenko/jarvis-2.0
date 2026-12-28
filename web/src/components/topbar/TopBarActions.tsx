import type { FC } from 'react'
import { FolderOpen, LayoutDashboard, Settings } from 'lucide-react'
import { cn, useT } from '@/lib'
import { useWorkspaceStore, WorkspaceTabEnum } from '@/store'

export const TopBarActions: FC = () => {
  const activeTab = useWorkspaceStore((state) => state.activeTab)
  const setActiveTab = useWorkspaceStore((state) => state.setActiveTab)
  const setFilesOpen = useWorkspaceStore((state) => state.setFilesOpen)
  const openPrefsAt = useWorkspaceStore((state) => state.openPrefsAt)
  const { t } = useT()
  const isDashboard = activeTab === WorkspaceTabEnum.Dashboard

  return (
    <div className="flex shrink-0 items-center gap-1.5 md:gap-2">
      <button
        type="button"
        onClick={() => setFilesOpen(true)}
        aria-label={t('nav.files')}
        className="inline-flex h-8 w-8 items-center justify-center gap-2 rounded-full border border-hairline bg-surface text-sm font-medium text-ink shadow-soft transition-transform duration-150 hover:border-hairline-strong active:scale-95 sm:w-auto sm:px-3 md:h-10 md:px-4"
      >
        <FolderOpen size={15} className="text-slate" aria-hidden="true" />
        <span className="hidden sm:inline">{t('nav.files')}</span>
      </button>
      <button
        type="button"
        onClick={() => setActiveTab(isDashboard ? WorkspaceTabEnum.Lab : WorkspaceTabEnum.Dashboard)}
        aria-label={t('nav.dashboard')}
        aria-current={isDashboard ? 'page' : undefined}
        className={cn(
          'flex h-8 w-8 items-center justify-center rounded-full border shadow-soft transition-transform duration-150 active:scale-95 md:h-10 md:w-10',
          isDashboard
            ? 'border-slate bg-slate-soft text-slate'
            : 'border-hairline bg-surface text-ink-secondary hover:border-hairline-strong hover:text-ink',
        )}
      >
        <LayoutDashboard size={15} aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={() => openPrefsAt('general')}
        aria-label={t('nav.settings')}
        className="flex h-8 w-8 items-center justify-center rounded-full border border-hairline bg-surface text-ink-secondary shadow-soft transition-transform duration-150 hover:border-hairline-strong hover:text-ink active:scale-95 md:h-10 md:w-10"
      >
        <Settings size={15} aria-hidden="true" />
      </button>
    </div>
  )
}
