import type { FC, ReactNode } from 'react'
import { cn } from '@/lib'

export interface IBadgeProps {
  tone?: 'neutral' | 'slate' | 'sage' | 'coral' | 'amber' | 'plum' | 'teal'
  children: ReactNode
  className?: string
}

export const Badge: FC<IBadgeProps> = ({ tone = 'neutral', children, className }) => {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        tone === 'neutral' && 'bg-surface-2 text-ink-secondary',
        tone === 'slate' && 'bg-slate-soft text-slate',
        tone === 'sage' && 'bg-sage-soft text-sage',
        tone === 'coral' && 'bg-coral-soft text-coral',
        tone === 'amber' && 'bg-amber-soft text-amber',
        tone === 'plum' && 'bg-plum-soft text-plum',
        tone === 'teal' && 'bg-teal-soft text-teal',
        className,
      )}
    >
      {children}
    </span>
  )
}
