import type { FC } from 'react'
import { BookOpen } from 'lucide-react'
import { cn, useT } from '@/lib'

export interface IModelVerifyButtonProps {
  status: 'pass' | 'warn' | 'fail'
  onClick: () => void
}

export const ModelVerifyButton: FC<IModelVerifyButtonProps> = ({ status, onClick }) => {
  const { t } = useT()
  const iconTone = status === 'pass' ? 'text-sage' : status === 'warn' ? 'text-amber' : 'text-coral'

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={t('lab.modelLogic')}
      title={t('lab.modelLogic')}
      className="group inline-flex h-8 min-w-8 items-center justify-center rounded-full bg-surface/85 px-2 text-xs font-medium text-ink shadow-float backdrop-blur-md hover:bg-surface"
    >
      <BookOpen size={14} className={cn('shrink-0', iconTone)} aria-hidden="true" />
      <span
        className="max-w-0 overflow-hidden whitespace-nowrap opacity-0 group-hover:ml-1.5 group-hover:max-w-44 group-hover:opacity-100 group-focus-visible:ml-1.5 group-focus-visible:max-w-44 group-focus-visible:opacity-100"
        style={{ transition: 'max-width 220ms var(--ease-editorial), opacity 180ms var(--ease-editorial), margin 220ms var(--ease-editorial)' }}
      >
        {t('lab.modelLogic')}
      </span>
    </button>
  )
}
