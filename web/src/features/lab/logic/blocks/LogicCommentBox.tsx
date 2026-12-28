import { useEffect, useState, type FC } from 'react'
import { MessageSquarePlus, MessageSquareText, Trash2 } from 'lucide-react'
import { cn, useT } from '@/lib'

export interface ILogicCommentBoxProps {
  blockId: string
  value: string
  onChange: (blockId: string, nextValue: string) => void
}

export const LogicCommentBox: FC<ILogicCommentBoxProps> = ({ blockId, value, onChange }) => {
  const { t } = useT()
  const hasComment = value.trim().length > 0
  const [isOpen, setIsOpen] = useState(hasComment)

  useEffect(() => {
    if (hasComment) setIsOpen(true)
  }, [hasComment])

  return (
    <div className="flex flex-col gap-2 border-t border-hairline pt-3">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className={cn(
            'inline-flex h-7 items-center gap-2 rounded-lg px-2 text-xs font-medium transition-colors',
            hasComment
              ? 'bg-plum-soft text-plum hover:bg-plum-soft/80'
              : 'text-ink-muted hover:bg-surface-2 hover:text-ink',
          )}
        >
          {hasComment
            ? <MessageSquareText size={14} aria-hidden="true" />
            : <MessageSquarePlus size={14} aria-hidden="true" />}
          <span>{hasComment ? t('logic.editComment') : t('logic.comment')}</span>
        </button>
        {hasComment && isOpen && (
          <button
            type="button"
            onClick={() => { onChange(blockId, ''); setIsOpen(false) }}
            className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs text-ink-muted transition-colors hover:bg-surface-2 hover:text-coral"
            aria-label={t('logic.clearComment')}
          >
            <Trash2 size={12} aria-hidden="true" />
            <span>{t('logic.clearComment')}</span>
          </button>
        )}
      </div>
      {isOpen && (
        <textarea
          value={value}
          rows={2}
          onChange={(event) => onChange(blockId, event.target.value)}
          placeholder={t('logic.commentPlaceholder')}
          className="anim-fade-in w-full resize-y rounded-xl border border-hairline bg-surface-2 px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-slate focus:outline-none"
        />
      )}
    </div>
  )
}
