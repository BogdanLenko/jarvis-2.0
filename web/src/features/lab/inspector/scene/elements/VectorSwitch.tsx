import type { FC } from 'react'
import { cn } from '@/lib'

export interface IVectorSwitchProps {
  checked: boolean
  label: string
  onToggle: () => void
  size?: 'sm' | 'md'
}

export const VectorSwitch: FC<IVectorSwitchProps> = ({ checked, label, onToggle, size = 'sm' }) => {
  const isMd = size === 'md'
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={(event) => { event.stopPropagation(); onToggle() }}
      className={cn(
        'relative inline-flex shrink-0 items-center rounded-full border border-hairline transition-colors duration-150',
        isMd ? 'h-6 w-11' : 'h-5 w-9',
        checked ? 'bg-slate' : 'bg-surface-2',
      )}
    >
      <span
        className={cn(
          'inline-block rounded-full bg-surface shadow-soft transition-transform duration-150',
          isMd ? 'h-4 w-4' : 'h-3 w-3',
          isMd ? (checked ? 'translate-x-6' : 'translate-x-1') : (checked ? 'translate-x-5' : 'translate-x-1'),
        )}
      />
    </button>
  )
}
