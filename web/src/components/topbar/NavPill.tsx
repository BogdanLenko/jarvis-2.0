import type { FC } from 'react'
import { Box, GraduationCap, LayoutGrid } from 'lucide-react'
import { cn, useT, type TTranslationKey } from '@/lib'
import { useWorkspaceStore, WorkspaceTabEnum, type TWorkspaceTab } from '@/store'

const TABS: Array<{ id: TWorkspaceTab; key: TTranslationKey; icon: FC<{ size?: number }> }> = [
  { id: WorkspaceTabEnum.Lab, key: 'nav.lab', icon: Box },
  { id: WorkspaceTabEnum.Board, key: 'nav.board', icon: LayoutGrid },
  { id: WorkspaceTabEnum.Study, key: 'nav.study', icon: GraduationCap },
]

export const NavPill: FC = () => {
  const activeTab = useWorkspaceStore((state) => state.activeTab)
  const setActiveTab = useWorkspaceStore((state) => state.setActiveTab)
  const { t } = useT()

  return (
    <nav
      aria-label="Primary navigation"
      className="inline-flex min-w-0 items-center gap-0.5 rounded-full border border-hairline bg-surface p-0.5 shadow-soft overflow-x-auto max-w-full sm:gap-1 sm:p-1"
    >
      {TABS.map((tab) => {
        const Icon = tab.icon
        const isActive = activeTab === tab.id
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            aria-current={isActive ? 'page' : undefined}
            className={cn(
              'inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-2.5 text-xs font-medium whitespace-nowrap transition-colors duration-150 sm:px-3.5 md:gap-2 md:px-4 md:text-sm',
              isActive ? 'bg-surface-2 text-ink' : 'text-ink-secondary hover:text-ink',
            )}
          >
            <Icon size={15} />
            <span>{t(tab.key)}</span>
          </button>
        )
      })}
    </nav>
  )
}
