import type { FC } from 'react'
import { AlertTriangle, BookOpen, ShieldAlert } from 'lucide-react'
import { MathSymbol } from '@/features/lab/inspector/scene'
import type { TForceKind } from '@/features/lab/scene/hybrid2d/renderer'
import { cn, useT } from '@/lib'

export interface IHybrid2dHudProps {
  status: 'pass' | 'warn' | 'fail'
  failedCount: number
  runtimeError: string | null
  regime: { level: 'ok' | 'warn' | 'danger'; note: string } | null
  phases: Record<string, string>
  visibleForces: Record<TForceKind, boolean>
  onToggleForce: (kind: TForceKind) => void
  onOpenLogic: () => void
}

const FORCE_CHIPS: Array<{ kind: TForceKind; label: string }> = [
  { kind: 'gravity', label: 'mg' },
  { kind: 'normal', label: 'N' },
  { kind: 'tension', label: 'T' },
  { kind: 'friction', label: 'F_fr' },
]

export const Hybrid2dHud: FC<IHybrid2dHudProps> = ({
  status, failedCount, runtimeError, regime, phases, visibleForces, onToggleForce, onOpenLogic,
}) => {
  const { t } = useT()
  const phaseEntries = Object.entries(phases)

  return (
    <>
      <div className="absolute left-3 top-3 flex max-w-full flex-wrap items-center gap-2 pr-3">
        <button
          type="button"
          onClick={onOpenLogic}
          className="inline-flex h-8 items-center gap-2 rounded-full border border-hairline bg-surface/90 px-3 text-xs font-medium text-ink shadow-soft backdrop-blur hover:bg-surface"
        >
          <span className={cn('h-2 w-2 rounded-full', status === 'pass' ? 'bg-sage' : status === 'warn' ? 'bg-amber' : 'bg-coral')} aria-hidden="true" />
          <BookOpen size={14} className="text-slate" aria-hidden="true" />
          <span>{t('lab.modelLogic')}</span>
        </button>
        <div className="flex items-center gap-1 rounded-full border border-hairline bg-surface/90 p-1 shadow-soft backdrop-blur">
          {FORCE_CHIPS.map((ch) => (
            <button
              key={ch.kind}
              type="button"
              onClick={() => onToggleForce(ch.kind)}
              className={cn(
                'h-6 rounded-full px-2 text-xs font-medium transition-colors',
                visibleForces[ch.kind] ? 'bg-surface-2 text-ink' : 'text-ink-muted opacity-60',
              )}
            >
              <MathSymbol text={ch.label} />
            </button>
          ))}
        </div>
        {phaseEntries.map(([id, ph]) => (
          <span key={id} className="rounded-full border border-hairline bg-surface/90 px-2 py-1 tabular-mono text-xs text-ink-secondary">
            {id}:{ph}
          </span>
        ))}
        {regime && regime.level !== 'ok' && (
          <div className={cn('inline-flex h-8 items-center gap-1 rounded-full border px-3 text-xs font-medium', regime.level === 'danger' ? 'border-coral/40 bg-coral-soft text-coral' : 'border-amber/40 bg-amber-soft text-amber')}>
            <AlertTriangle size={14} aria-hidden="true" />
            <span>{regime.note}</span>
          </div>
        )}
      </div>
      {(runtimeError || failedCount > 0) && (
        <div role="alert" className="absolute left-1/2 top-16 flex max-w-xl -translate-x-1/2 items-center gap-2 rounded-2xl border border-coral/40 bg-coral-soft px-4 py-2 text-xs font-medium text-coral shadow-soft">
          <ShieldAlert size={16} className="shrink-0" aria-hidden="true" />
          <span className="truncate">{runtimeError ?? `${t('logic.failedBanner')} (${failedCount})`}</span>
          <button type="button" onClick={onOpenLogic} className="shrink-0 underline underline-offset-2">{t('logic.openReport')}</button>
        </div>
      )}
    </>
  )
}
