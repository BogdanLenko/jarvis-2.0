import { useEffect, useMemo, useState, type FC } from 'react'
import { Button, Modal } from '@/components/ui'
import { renderLatexHtml, useT } from '@/lib'

const SNIPPETS = [
  { label: 'a/b', code: '\\frac{a}{b}' },
  { label: '√x', code: '\\sqrt{x}' },
  { label: '∫', code: '\\int_{a}^{b} f(x)\\,dx' },
  { label: '∑', code: '\\sum_{i=1}^{n} x_i' },
  { label: '∂/∂t', code: '\\frac{\\partial f}{\\partial t}' },
  { label: 'ω/θ', code: '\\ddot{\\theta} + \\frac{g}{l}\\sin\\theta = 0' },
] as const

export interface IBoardFormulaModalProps {
  isOpen: boolean
  initialTitle: string
  initialLatex: string
  onClose: () => void
  onSubmit: (title: string, latex: string) => void
}

export const BoardFormulaModal: FC<IBoardFormulaModalProps> = ({
  isOpen,
  initialTitle,
  initialLatex,
  onClose,
  onSubmit,
}) => {
  const { t } = useT()
  const [title, setTitle] = useState(initialTitle)
  const [latex, setLatex] = useState(initialLatex)

  useEffect(() => {
    if (isOpen) { setTitle(initialTitle); setLatex(initialLatex) }
  }, [isOpen, initialTitle, initialLatex])

  const previewHtml = useMemo(
    () => (latex.trim() ? renderLatexHtml(latex, true) : ''),
    [latex],
  )

  const submit = (): void => {
    if (!latex.trim()) return
    onSubmit(title.trim() || t('board.formula'), latex.trim())
    onClose()
  }

  return (
    <Modal isOpen={isOpen} title={t('board.formula')} onClose={onClose} size="md">
      <div className="flex flex-col gap-4 p-6">
        <div className="flex flex-col gap-1">
          <label className="text-xs font-medium text-ink-muted">{t('board.formulaTitle')}</label>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={t('board.formula')}
            className="h-10 rounded-xl border border-hairline bg-surface-2 px-3 text-sm text-ink placeholder:text-ink-muted focus:border-slate focus:outline-none"
          />
        </div>

        <div className="flex flex-col gap-2">
          <label className="text-xs font-medium text-ink-muted">{t('board.formulaInput')}</label>
          <textarea
            value={latex}
            autoFocus
            rows={3}
            onChange={(event) => setLatex(event.target.value)}
            onKeyDown={(event) => { if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') { event.preventDefault(); submit() } }}
            placeholder="\int_0^\infty e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2}"
            className="w-full resize-y rounded-xl border border-hairline bg-surface-2 p-3 tabular-mono text-sm text-ink placeholder:text-ink-muted focus:border-slate focus:outline-none"
          />
          <div className="flex flex-wrap gap-1">
            {SNIPPETS.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => setLatex((prev) => (prev.trim() ? `${prev} ${item.code}` : item.code))}
                className="rounded-lg border border-hairline bg-surface px-2 py-1 tabular-mono text-xs text-ink-secondary transition-colors hover:border-slate hover:text-slate"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium text-ink-muted">{t('board.formulaPreview')}</span>
          <div className="flex min-h-20 items-center justify-center overflow-x-auto rounded-2xl border border-hairline bg-surface-2 px-4 py-4 text-ink">
            {previewHtml ? (
              <div dangerouslySetInnerHTML={{ __html: previewHtml }} />
            ) : (
              <span className="text-xs text-ink-muted">LaTeX…</span>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={onClose}>{t('common.cancel')}</Button>
          <Button size="sm" variant="primary" disabled={!latex.trim()} onClick={submit}>{t('common.save')}</Button>
        </div>
      </div>
    </Modal>
  )
}
