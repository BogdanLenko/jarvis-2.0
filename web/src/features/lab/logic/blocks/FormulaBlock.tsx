import { useMemo, type FC } from 'react'
import { renderLatexHtml } from '@/lib'

export interface IFormulaBlockProps {
  formula: string
}

export const FormulaBlock: FC<IFormulaBlockProps> = ({ formula }) => {
  const html = useMemo(() => renderLatexHtml(formula, true), [formula])
  return (
    <div
      className="max-w-full overflow-x-auto rounded-xl bg-surface-2 px-4 py-3 text-center text-ink"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}
