import type { ButtonHTMLAttributes, FC, ReactNode } from 'react'
import { cn } from '@/lib'

export interface IButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'primary' | 'ghost' | 'danger'
  size?: 'sm' | 'md'
  children: ReactNode
}

export const Button: FC<IButtonProps> = ({
  variant = 'default',
  size = 'md',
  className,
  children,
  ...rest
}) => {
  return (
    <button
      type={rest.type ?? 'button'}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-transform duration-150 active:scale-95 disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap',
        size === 'sm' ? 'h-8 px-3 text-sm' : 'h-10 px-4 text-sm',
        variant === 'default' && 'bg-surface text-ink border border-hairline hover:border-hairline-strong shadow-soft',
        variant === 'primary' && 'bg-slate text-surface border border-transparent hover:opacity-90',
        variant === 'ghost' && 'bg-transparent text-ink-secondary hover:bg-surface-2 hover:text-ink border border-transparent',
        variant === 'danger' && 'bg-coral-soft text-coral border border-transparent hover:opacity-90',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  )
}
