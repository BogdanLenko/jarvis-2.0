import { useMemo, useState, type FC } from 'react'
import { Plus, Save } from 'lucide-react'
import { Button } from '@/components/ui'
import { useT } from '@/lib'

export interface ICsvViewerProps {
  content: string
  fileName: string
  onSave: (csvText: string) => Promise<void>
}

function parseCsvLine(line: string, sep: string): string[] {
  const cells: string[] = []
  let current = ''
  let inQuotes = false
  for (let index = 0; index < line.length; index++) {
    const ch = line[index]
    if (ch === '"') {
      if (inQuotes && line[index + 1] === '"') { current += '"'; index += 1 }
      else inQuotes = !inQuotes
    } else if (ch === sep && !inQuotes) {
      cells.push(current.trim()); current = ''
    } else {
      current += ch
    }
  }
  cells.push(current.trim())
  return cells
}

function serializeCell(value: string, sep: string): string {
  if (value.includes(sep) || value.includes('"') || value.includes('\n')) {
    return `"${value.replace(/"/g, '""')}"`
  }
  return value
}

export const CsvViewer: FC<ICsvViewerProps> = ({ content, fileName, onSave }) => {
  const { t } = useT()
  const parsed = useMemo(() => {
    const lines = content.split(/\r?\n/).filter((line) => line.trim().length > 0)
    if (lines.length === 0) return { sep: ',', headers: [] as string[], rows: [] as string[][] }
    const sep = (lines[0] ?? '').includes(';') ? ';' : ','
    const matrix = lines.map((line) => parseCsvLine(line, sep))
    return { sep, headers: matrix[0] ?? [], rows: matrix.slice(1) }
  }, [content])

  const [headers, setHeaders] = useState<string[]>(parsed.headers)
  const [rows, setRows] = useState<string[][]>(parsed.rows)
  const [isDirty, setIsDirty] = useState(false)
  const [isSaving, setIsSaving] = useState(false)

  if (headers.length === 0) {
    return <div className="p-8 text-sm text-ink-muted">CSV-файл пуст.</div>
  }

  const updateHeader = (colIndex: number, value: string): void => {
    setHeaders((prev) => prev.map((cell, idx) => (idx === colIndex ? value : cell)))
    setIsDirty(true)
  }

  const updateCell = (rowIndex: number, colIndex: number, value: string): void => {
    setRows((prev) => prev.map((row, rIdx) => {
      if (rIdx !== rowIndex) return row
      const next = [...row]
      while (next.length < headers.length) next.push('')
      next[colIndex] = value
      return next
    }))
    setIsDirty(true)
  }

  const addRow = (): void => {
    setRows((prev) => [...prev, headers.map(() => '')])
    setIsDirty(true)
  }

  const handleSave = async (): Promise<void> => {
    setIsSaving(true)
    try {
      const headerLine = headers.map((cell) => serializeCell(cell, parsed.sep)).join(parsed.sep)
      const bodyLines = rows.map((row) =>
        headers.map((_, colIdx) => serializeCell(row[colIdx] ?? '', parsed.sep)).join(parsed.sep),
      )
      await onSave([headerLine, ...bodyLines].join('\n'))
      setIsDirty(false)
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="flex h-full flex-col gap-3 p-6 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-baseline gap-3">
          <h2 className="text-base font-semibold text-ink">{fileName}</h2>
          <span className="tabular-mono text-xs text-ink-muted">
            {rows.length} × {headers.length}{isDirty ? ` · ${t('lab.unsaved')}` : ''}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={addRow}>
            <Plus size={16} aria-hidden="true" />
            <span>{t('lab.row')}</span>
          </Button>
          <Button size="sm" variant={isDirty ? 'primary' : 'default'} onClick={() => void handleSave()} disabled={isSaving || !isDirty}>
            <Save size={16} aria-hidden="true" />
            <span>{isSaving ? t('common.saving') : t('common.save')}</span>
          </Button>
        </div>
      </div>
      <div className="smooth-scroll min-h-0 flex-1 overflow-auto rounded-2xl border border-hairline bg-surface shadow-soft">
        <table className="w-full border-collapse text-sm tabular-mono">
          <thead className="sticky top-0 z-10 bg-surface-2">
            <tr>
              {headers.map((header, colIndex) => (
                <th key={colIndex} className="border-b border-r border-hairline last:border-r-0 p-1 text-left">
                  <input
                    value={header}
                    onChange={(event) => updateHeader(colIndex, event.target.value)}
                    aria-label={`Заголовок столбца ${colIndex + 1}`}
                    className="w-full min-w-24 rounded-lg bg-transparent px-3 py-2 font-medium text-ink-secondary focus:bg-surface focus:text-ink"
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={rowIndex} className="hover:bg-surface-2/40">
                {headers.map((_, colIndex) => (
                  <td key={colIndex} className="border-b border-r border-hairline last:border-r-0 p-1">
                    <input
                      value={row[colIndex] ?? ''}
                      onChange={(event) => updateCell(rowIndex, colIndex, event.target.value)}
                      aria-label={`Ячейка ${rowIndex + 1}:${colIndex + 1}`}
                      className="w-full min-w-24 rounded-lg bg-transparent px-3 py-1 text-ink focus:bg-surface-2"
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
