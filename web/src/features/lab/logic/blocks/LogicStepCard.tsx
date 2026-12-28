import { useState, type FC } from 'react'
import { Code2 } from 'lucide-react'
import { Badge } from '@/components/ui'
import { FormulaBlock } from '@/features/lab/logic/blocks/FormulaBlock'
import { LogicCommentBox } from '@/features/lab/logic/blocks/LogicCommentBox'
import type { IModelLogicStep } from '@/features/lab/logic/model-logic-types'
import { cn, useT } from '@/lib'

export interface ILogicStepCardProps {
  step: IModelLogicStep
  comment: string
  onCommentChange: (blockId: string, value: string) => void
}

export const LogicStepCard: FC<ILogicStepCardProps> = ({ step, comment, onCommentChange }) => {
  const { t } = useT()
  const [isCodeOpen, setIsCodeOpen] = useState(false)
  const blockId = `step-${step.id}`
  const hasComment = comment.trim().length > 0

  return (
    <article
      className={cn(
        'flex min-w-0 flex-col gap-3 overflow-hidden rounded-2xl border bg-surface p-4 shadow-soft transition-colors sm:p-5',
        hasComment ? 'border-plum/40' : 'border-hairline',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Badge tone="slate">{t('logic.step')} {step.id}</Badge>
          <h3 className="break-words text-sm font-semibold text-ink">{step.title}</h3>
        </div>
        {step.codeRef && <span className="max-w-full break-all tabular-mono text-xs text-ink-muted">{step.codeRef}</span>}
      </div>
      <p className="break-words text-sm leading-relaxed text-ink-secondary">{step.description}</p>
      <FormulaBlock formula={step.formula} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        {step.live && (
          <div className="max-w-full break-words rounded-lg bg-slate-soft px-3 py-2 tabular-mono text-xs text-slate">
            {t('logic.live')}: {step.live}
          </div>
        )}
        {step.sourceCode && (
          <button
            type="button"
            onClick={() => setIsCodeOpen((prev) => !prev)}
            className="inline-flex h-8 shrink-0 items-center gap-2 rounded-lg px-2 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <Code2 size={14} aria-hidden="true" />
            <span>{isCodeOpen ? t('logic.hideCode') : t('logic.runtimeCode')}</span>
          </button>
        )}
      </div>
      {isCodeOpen && step.sourceCode && (
        <pre className="anim-fade-in max-w-full whitespace-pre-wrap break-words rounded-xl border border-hairline bg-surface-2 p-3 tabular-mono text-xs leading-relaxed text-ink-secondary">
          {step.sourceCode}
        </pre>
      )}
      <LogicCommentBox blockId={blockId} value={comment} onChange={onCommentChange} />
    </article>
  )
}
