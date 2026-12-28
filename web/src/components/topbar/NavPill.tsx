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
      className="inline-flex items-center gap-1 rounded-full border border-hairline bg-surface p-1 shadow-soft overflow-x-auto max-w-full"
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
              'inline-flex h-8 items-center gap-2 rounded-full px-4 text-sm font-medium whitespace-nowrap transition-colors duration-150',
              isActive ? 'bg-surface-2 text-ink' : 'text-ink-secondary hover:text-ink',
            )}
          >
            <Icon size={16} />
            <span>{t(tab.key)}</span>
          </button>
        )
      })}
    </nav>
  )
}
