import type { FC } from 'react'
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react'
import { cn } from '@/lib'
import { useWorkspaceStore } from '@/store'

export const ToastHost: FC = () => {
  const toasts = useWorkspaceStore((state) => state.toasts)
  const dismissToast = useWorkspaceStore((state) => state.dismissToast)

  if (toasts.length === 0) return null

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm" role="status" aria-live="polite">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={cn(
            'anim-pop-in flex items-center gap-3 rounded-2xl border bg-surface px-4 py-3 shadow-float',
            toast.tone === 'error' ? 'border-coral' : toast.tone === 'success' ? 'border-sage' : 'border-hairline-strong',
          )}
        >
          {toast.tone === 'success' && <CheckCircle2 size={16} className="shrink-0 text-sage" aria-hidden="true" />}
          {toast.tone === 'error' && <AlertCircle size={16} className="shrink-0 text-coral" aria-hidden="true" />}
          {toast.tone === 'info' && <Info size={16} className="shrink-0 text-slate" aria-hidden="true" />}
          <span className="flex-1 text-sm text-ink">{toast.message}</span>
          {toast.actionLabel && toast.onAction && (
            <button
              type="button"
              onClick={() => { toast.onAction?.(); dismissToast(toast.id) }}
              className="rounded-lg bg-slate-soft px-2.5 py-1 text-xs font-medium text-slate hover:opacity-85 whitespace-nowrap"
            >
              {toast.actionLabel}
            </button>
          )}
          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            aria-label="Скрыть уведомление"
            className="text-ink-muted hover:text-ink"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  )
}
