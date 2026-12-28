import type { FC, ReactNode } from 'react'

export interface IEmptyStateProps {
  icon?: ReactNode
  title: string
  description?: string
  action?: ReactNode
}

export const EmptyState: FC<IEmptyStateProps> = ({ icon, title, description, action }) => {
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-8 text-center">
      {icon && <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-2 text-ink-muted">{icon}</div>}
      <h3 className="text-base font-medium text-ink">{title}</h3>
      {description && <p className="max-w-sm text-sm text-ink-muted">{description}</p>}
      {action && <div className="pt-2">{action}</div>}
    </div>
  )
}
