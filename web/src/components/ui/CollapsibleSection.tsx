import { useState, type FC, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib'

export interface ICollapsibleSectionProps {
  title: string
  defaultOpen?: boolean
  badge?: string
  children: ReactNode
}

export const CollapsibleSection: FC<ICollapsibleSectionProps> = ({
  title,
  defaultOpen = true,
  badge,
  children,
}) => {
  const [isOpen, setIsOpen] = useState(defaultOpen)

  return (
    <section className="border-b border-hairline last:border-b-0">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-surface-2/60"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-sm font-semibold text-ink truncate">{title}</span>
          {badge && (
            <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs tabular-mono text-ink-muted">
              {badge}
            </span>
          )}
        </div>
        <ChevronDown
          size={16}
          aria-hidden="true"
          className={cn(
            'shrink-0 text-ink-muted transition-transform duration-200',
            isOpen ? 'rotate-0' : '-rotate-90',
          )}
        />
      </button>
      <div className="collapse-body" data-open={isOpen}>
        <div className="collapse-inner">
          <div className="flex flex-col gap-3 px-4 pb-4 pt-1">{children}</div>
        </div>
      </div>
    </section>
  )
}
