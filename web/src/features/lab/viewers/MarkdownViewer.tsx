import { useMemo, useState, type FC } from 'react'
import { Save } from 'lucide-react'
import { Button } from '@/components/ui'
import { cn, renderMarkdownWithLatex, useT } from '@/lib'

export interface IMarkdownViewerProps {
  initialContent: string
  fileName: string
  onSave: (content: string) => Promise<void>
}

export const MarkdownViewer: FC<IMarkdownViewerProps> = ({ initialContent, fileName, onSave }) => {
  const { t } = useT()
  const [content, setContent] = useState(initialContent)
  const [mode, setMode] = useState<'preview' | 'edit'>('preview')
  const [isSaving, setIsSaving] = useState(false)
  const html = useMemo(() => renderMarkdownWithLatex(content), [content])

  const handleSave = async (): Promise<void> => {
    setIsSaving(true)
    try { await onSave(content) } finally { setIsSaving(false) }
  }

  return (
    <div className="flex h-full flex-col gap-3 p-6 overflow-hidden">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-base font-semibold text-ink">{fileName}</h2>
          <div className="inline-flex rounded-full border border-hairline bg-surface-2 p-1">
            <button
              type="button"
              onClick={() => setMode('preview')}
              className={cn('rounded-full px-3 py-1 text-xs font-medium', mode === 'preview' ? 'bg-surface text-ink shadow-soft' : 'text-ink-muted')}
            >
              {t('lab.preview')}
            </button>
            <button
              type="button"
              onClick={() => setMode('edit')}
              className={cn('rounded-full px-3 py-1 text-xs font-medium', mode === 'edit' ? 'bg-surface text-ink shadow-soft' : 'text-ink-muted')}
            >
              {t('lab.editor')}
            </button>
          </div>
        </div>
        {mode === 'edit' && (
          <Button size="sm" variant="primary" onClick={() => void handleSave()} disabled={isSaving}>
            <Save size={16} aria-hidden="true" />
            <span>{isSaving ? t('common.saving') : t('common.save')}</span>
          </Button>
        )}
      </div>
      <div className="smooth-scroll min-h-0 flex-1 overflow-auto rounded-2xl border border-hairline bg-surface p-6 shadow-soft">
        {mode === 'preview' ? (
          <article className="markdown-preview max-w-3xl text-base text-ink" dangerouslySetInnerHTML={{ __html: html }} />
        ) : (
          <textarea
            value={content}
            onChange={(event) => setContent(event.target.value)}
            className="smooth-scroll h-full min-h-64 w-full resize-none bg-transparent tabular-mono text-sm leading-relaxed text-ink focus:shadow-none"
          />
        )}
      </div>
    </div>
  )
}
