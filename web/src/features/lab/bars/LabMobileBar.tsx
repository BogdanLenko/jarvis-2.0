import type { FC } from 'react'
import { Box, FolderTree, SlidersHorizontal } from 'lucide-react'
import { cn, useT, type TTranslationKey } from '@/lib'

export type TMobileLabPane = 'files' | 'canvas' | 'inspector'

export interface ILabMobileBarProps {
  activePane: TMobileLabPane
  onSelect: (pane: TMobileLabPane) => void
}

const ITEMS: Array<{ id: TMobileLabPane; key: TTranslationKey; icon: FC<{ size?: number }> }> = [
  { id: 'files', key: 'nav.files', icon: FolderTree },
  { id: 'canvas', key: 'lab.viewPane', icon: Box },
  { id: 'inspector', key: 'lab.inspector', icon: SlidersHorizontal },
]

export const LabMobileBar: FC<ILabMobileBarProps> = ({ activePane, onSelect }) => {
  const { t } = useT()

  return (
    <nav
      aria-label="Workspace panels"
      className="safe-pb shrink-0 px-3 pt-2 lg:hidden"
    >
      <div className="mx-auto grid w-full max-w-sm grid-cols-3 gap-1 rounded-full border border-hairline bg-surface p-1 shadow-float">
        {ITEMS.map((item) => {
          const Icon = item.icon
          const isActive = activePane === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              aria-current={isActive ? 'true' : undefined}
              className={cn(
                'flex h-10 items-center justify-center gap-1.5 rounded-full px-2 text-xs font-medium whitespace-nowrap transition-colors duration-150',
                isActive ? 'bg-surface-2 text-ink shadow-soft' : 'text-ink-secondary hover:text-ink',
              )}
            >
              <Icon size={15} />
              <span className="truncate">{t(item.key)}</span>
            </button>
          )
        })}
      </div>
    </nav>
  )
}
