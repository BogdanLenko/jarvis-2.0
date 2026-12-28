import { useState, type FC } from 'react'
import { AlertTriangle, CheckCircle2, Code2, XCircle } from 'lucide-react'
import { Badge } from '@/components/ui'
import { LogicCommentBox } from '@/features/lab/logic/blocks'
import type { IModelLogicCheck } from '@/features/lab/logic/model-logic-types'
import { cn, useT } from '@/lib'

export interface ILogicChecksPanelProps {
  checks: IModelLogicCheck[]
  comment: string
  onCommentChange: (blockId: string, value: string) => void
}

const CheckRow: FC<{ check: IModelLogicCheck }> = ({ check }) => {
  const { t } = useT()
  const [isTestOpen, setIsTestOpen] = useState(false)
  const sev = check.severity ?? (check.passed ? 'pass' : 'fail')
  return (
    <div className={cn('flex min-w-0 flex-col gap-2 overflow-hidden rounded-xl border p-3 text-xs', sev === 'fail' ? 'border-coral/40 bg-coral-soft/60' : sev === 'warn' ? 'border-amber/40 bg-amber-soft/60' : 'border-hairline bg-surface-2')}>
      <div className="flex items-start gap-2">
        {sev === 'pass' ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-sage" aria-hidden="true" />
          : sev === 'warn' ? <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber" aria-hidden="true" />
          : <XCircle size={16} className="mt-0.5 shrink-0 text-coral" aria-hidden="true" />}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="break-words font-medium text-ink">{check.label}</span>
            {check.testCode && (
              <button type="button" onClick={() => setIsTestOpen((prev) => !prev)} className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-ink-muted hover:bg-surface hover:text-ink">
                <Code2 size={12} aria-hidden="true" /><span>{t('logic.testCode')}</span>
              </button>
            )}
          </div>
          <div className="mt-1 break-words tabular-mono text-ink-muted">
            {t('logic.expected')}: <span className="text-ink-secondary">{check.expected}</span> · {t('logic.actual')}: <span className={sev === 'pass' ? 'text-sage' : sev === 'warn' ? 'text-amber' : 'text-coral'}>{check.actual}</span>
          </div>
        </div>
      </div>
      {isTestOpen && check.testCode && (
        <pre className="anim-fade-in max-w-full whitespace-pre-wrap break-words rounded-lg border border-hairline bg-surface p-2 tabular-mono text-ink-secondary">{check.testCode}</pre>
      )}
    </div>
  )
}

export const LogicChecksPanel: FC<ILogicChecksPanelProps> = ({ checks, comment, onCommentChange }) => {
  const { t } = useT()
  if (checks.length === 0) return null
  const passCount = checks.filter((c) => (c.severity ?? (c.passed ? 'pass' : 'fail')) === 'pass').length
  const warnCount = checks.filter((c) => (c.severity ?? (c.passed ? 'pass' : 'fail')) === 'warn').length
  const failCount = checks.filter((c) => (c.severity ?? (c.passed ? 'pass' : 'fail')) === 'fail').length
  const autoChecks = checks.filter((c) => (c.group ?? 'auto') === 'auto')
  const domainChecks = checks.filter((c) => c.group === 'domain')
  const hasComment = comment.trim().length > 0

  return (
    <section className={cn('flex min-w-0 flex-col gap-3 overflow-hidden rounded-2xl border bg-surface p-4 shadow-soft sm:p-5', hasComment ? 'border-plum/40' : failCount > 0 ? 'border-coral/40' : 'border-hairline')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold text-ink">{t('logic.checks')}</span>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="sage">{passCount} {t('logic.statusPass')}</Badge>
          {warnCount > 0 && <Badge tone="amber">{warnCount} {t('logic.statusWarn')}</Badge>}
          {failCount > 0 && <Badge tone="coral">{failCount} {t('logic.statusFail')}</Badge>}
        </div>
      </div>
      {autoChecks.length > 0 && (
        <div className="flex flex-col gap-2">
          <div className="text-xs font-medium text-ink-muted">{t('logic.autoChecks')}</div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{autoChecks.map((check) => <CheckRow key={check.label} check={check} />)}</div>
        </div>
      )}
      {domainChecks.length > 0 && (
        <div className="flex flex-col gap-2">
          <div className="text-xs font-medium text-ink-muted">{t('logic.domainChecks')}</div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{domainChecks.map((check) => <CheckRow key={check.label} check={check} />)}</div>
        </div>
      )}
      <LogicCommentBox blockId="checks" value={comment} onChange={onCommentChange} />
    </section>
  )
}
