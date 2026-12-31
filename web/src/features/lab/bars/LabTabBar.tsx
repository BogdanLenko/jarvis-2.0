import type { FC } from 'react'
import { Activity, BookOpen, Box, FileText, X, Zap } from 'lucide-react'
import { TruncatedText } from '@/components/ui'
import { cn } from '@/lib'
import type { ILabTab } from '@/store'

export interface ILabTabBarProps {
  tabs: ILabTab[]
  activeId: string | null
  onSelect: (id: string) => void
  onClose: (id: string) => void
}

export const LabTabBar: FC<ILabTabBarProps> = ({ tabs, activeId, onSelect, onClose }) => {
  if (tabs.length === 0) return null

  return (
    <div className="flex h-12 shrink-0 items-center gap-1 overflow-x-auto border-b border-hairline bg-surface px-2">
      {tabs.map((tab) => {
        const isActive = tab.id === activeId
        const Icon = tab.kind === 'scene' ? Box : tab.kind === 'plot' ? Activity : tab.kind === 'circuit' ? Zap : tab.kind === 'logic' ? BookOpen : FileText
        return (
          <div
            key={tab.id}
            className={cn(
              'group flex h-8 shrink-0 items-center gap-2 rounded-lg pl-3 pr-1 text-sm transition-colors',
              isActive ? 'bg-surface-2 text-ink font-medium' : 'text-ink-secondary hover:bg-surface-2/60 hover:text-ink',
            )}
          >
            <button
              type="button"
              onClick={() => onSelect(tab.id)}
              className="flex items-center gap-2 max-w-xs"
            >
              <Icon size={16} aria-hidden="true" className={cn(tab.kind === 'scene' ? 'text-slate' : tab.kind === 'plot' ? 'text-teal' : tab.kind === 'circuit' ? 'text-amber' : tab.kind === 'logic' ? 'text-plum' : 'text-ink-muted')} />
              <TruncatedText>{tab.title}</TruncatedText>
            </button>
            <button
              type="button"
              onClick={() => onClose(tab.id)}
              aria-label={`Закрыть вкладку ${tab.title}`}
              className="flex h-6 w-6 items-center justify-center rounded-md text-ink-muted hover:bg-surface hover:text-ink"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        )
      })}
    </div>
  )
}
