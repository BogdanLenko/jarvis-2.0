import type { FC } from 'react'
import { cn } from '@/lib'

export interface IToggleControlProps {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}

export const ToggleControl: FC<IToggleControlProps> = ({ label, checked, onChange }) => {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-3 py-1 text-left text-sm"
    >
      <span className="text-ink-secondary">{label}</span>
      <span
        className={cn(
          'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-hairline transition-colors duration-150',
          checked ? 'bg-slate' : 'bg-surface-2',
        )}
      >
        <span
          className={cn(
            'inline-block h-4 w-4 rounded-full bg-surface shadow-soft transition-transform duration-150',
            checked ? 'translate-x-6' : 'translate-x-1',
          )}
        />
      </span>
    </button>
  )
}
