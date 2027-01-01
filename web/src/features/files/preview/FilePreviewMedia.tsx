import { useEffect, useMemo, useState, type FC } from 'react'
import { Box, FileText } from 'lucide-react'
import { Badge } from '@/components/ui'
import { apiClient, buildRawFileUrl } from '@/lib'
import type { IHubFileNode } from '@/store'

export interface IFilePreviewMediaProps {
  file: IHubFileNode
}

const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'])
const VIDEO_EXTS = new Set(['mp4', 'webm', 'mov'])
const TEXT_EXTS = new Set(['md', 'txt', 'py', 'ts', 'tsx', 'js', 'mjs', 'json', 'plot', 'circuit', 'typ', 'sh', 'log'])
const MAX_CSV_ROWS = 8; const MAX_CSV_COLS = 6; const MAX_TEXT_LINES = 24
interface IScenePreviewMeta { title?: string; description?: string; engine?: string; params?: unknown[] }

function parseCsvPreview(raw: string): { headers: string[]; rows: string[][]; extraRows: number; extraCols: number } {
  const lines = raw.split(/\r?\n/).filter((line) => line.trim().length > 0)
  if (lines.length === 0) return { headers: [], rows: [], extraRows: 0, extraCols: 0 }
  const sep = (lines[0] ?? '').includes(';') ? ';' : ','
  const split = (line: string): string[] => line.split(sep).map((cell) => cell.trim().replace(/^"|"$/g, ''))
  const allHeaders = split(lines[0] ?? '')
  const bodyLines = lines.slice(1)
  return {
    headers: allHeaders.slice(0, MAX_CSV_COLS),
    rows: bodyLines.slice(0, MAX_CSV_ROWS).map((line) => split(line).slice(0, MAX_CSV_COLS)),
    extraRows: Math.max(0, bodyLines.length - MAX_CSV_ROWS),
    extraCols: Math.max(0, allHeaders.length - MAX_CSV_COLS),
  }
}

export const FilePreviewMedia: FC<IFilePreviewMediaProps> = ({ file }) => {
  const ext = (file.ext || '').toLowerCase()
  const isImage = IMAGE_EXTS.has(ext); const isVideo = VIDEO_EXTS.has(ext); const isPdf = ext === 'pdf'
  const isCsv = ext === 'csv' || ext === 'tsv'; const isScene = file.kind === 'scene'
  const isText = TEXT_EXTS.has(ext) || file.kind === 'plot' || file.kind === 'circuit'
  const needsFetch = isCsv || isScene || isText
  const [content, setContent] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false); const [hasError, setHasError] = useState(false)

  useEffect(() => {
    if (!needsFetch) { setContent(null); setIsLoading(false); setHasError(false); return }
    let cancelled = false
    setIsLoading(true); setHasError(false)
    const targetPath = isScene ? `${file.path}/manifest.json` : file.path
    const params = new URLSearchParams({ scope: file.scope, path: targetPath })
    if (file.project) params.set('project', file.project)
    apiClient.get<{ content: string }>(`/api/files/content?${params.toString()}`)
      .then((res) => { if (!cancelled) setContent(res.content) })
      .catch(() => { if (!cancelled) { setHasError(true); setContent(null) } })
      .finally(() => { if (!cancelled) setIsLoading(false) })
    return () => { cancelled = true }
  }, [file.scope, file.project, file.path, isScene, needsFetch])

  const csvData = useMemo(() => (isCsv && content ? parseCsvPreview(content) : null), [isCsv, content])
  const sceneMeta = useMemo<IScenePreviewMeta | null>(() => {
    if (!isScene || !content) return null
    try { return JSON.parse(content) as IScenePreviewMeta } catch { return null }
  }, [isScene, content])

  const rawUrl = buildRawFileUrl(file.scope, file.path, file.project)

  if (isImage) return <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-xl bg-surface p-2"><img src={rawUrl} alt={file.name} className="max-h-full max-w-full rounded-lg object-contain" /></div>
  if (isVideo) return <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-xl bg-surface p-2"><video src={rawUrl} controls muted playsInline className="max-h-full max-w-full rounded-lg" /></div>
  if (isPdf) return <div className="flex min-h-0 flex-1 overflow-hidden rounded-xl bg-surface p-1"><iframe title={file.name} src={`${rawUrl}#toolbar=0&navpanes=0`} className="h-full w-full rounded-lg bg-surface" /></div>
  if (isLoading) return <div className="flex min-h-0 flex-1 items-center justify-center rounded-xl bg-surface p-4 text-xs text-ink-muted">Загрузка…</div>
  if (isScene) {
    return (
      <div className="smooth-scroll flex min-h-0 flex-1 flex-col gap-2 overflow-auto rounded-xl bg-surface p-3 text-xs">
        <div className="flex items-center gap-2">
          <Box size={16} className="shrink-0 text-slate" aria-hidden="true" />
          <span className="font-medium text-ink">{sceneMeta?.title ?? file.name}</span>
        </div>
        {sceneMeta?.description && <p className="leading-relaxed text-ink-secondary">{sceneMeta.description}</p>}
        <div className="mt-auto flex flex-wrap gap-1.5 pt-2">
          {sceneMeta?.engine && <Badge tone="slate">{sceneMeta.engine}</Badge>}
          {Array.isArray(sceneMeta?.params) && <Badge>{sceneMeta.params.length} params</Badge>}
        </div>
      </div>
    )
  }
  if (isCsv && csvData && csvData.headers.length > 0) {
    return (
      <div className="smooth-scroll flex min-h-0 flex-1 flex-col overflow-auto rounded-xl bg-surface">
        <table className="w-full border-collapse tabular-mono text-xs">
          <thead className="sticky top-0 z-10 bg-surface-2">
            <tr>
              {csvData.headers.map((header, idx) => (
                <th key={idx} className="border-b border-hairline px-2.5 py-1.5 text-left font-medium text-ink-secondary first:rounded-tl-xl last:rounded-tr-xl">{header}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {csvData.rows.map((row, rowIdx) => (
              <tr key={rowIdx}>
                {csvData.headers.map((_, colIdx) => (
                  <td key={colIdx} className="border-b border-hairline/60 px-2.5 py-1 text-ink truncate max-w-24">{row[colIdx] ?? ''}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {(csvData.extraRows > 0 || csvData.extraCols > 0) && (
          <div className="px-2.5 py-1.5 text-xs text-ink-muted">
            {csvData.extraRows > 0 ? `+${csvData.extraRows} rows` : ''}{csvData.extraRows > 0 && csvData.extraCols > 0 ? ' · ' : ''}{csvData.extraCols > 0 ? `+${csvData.extraCols} cols` : ''}
          </div>
        )}
      </div>
    )
  }
  if (isText && content !== null && !hasError) {
    const lines = content.split(/\r?\n/)
    const preview = lines.slice(0, MAX_TEXT_LINES).join('\n')
    const rest = Math.max(0, lines.length - MAX_TEXT_LINES)
    return (
      <div className="smooth-scroll flex min-h-0 flex-1 flex-col overflow-auto rounded-xl bg-surface p-3">
        <pre className="whitespace-pre-wrap break-words tabular-mono text-xs leading-relaxed text-ink-secondary">{preview || '—'}</pre>
        {rest > 0 && <span className="mt-2 text-xs text-ink-muted">+{rest} lines</span>}
      </div>
    )
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 rounded-xl bg-surface p-4 text-xs text-ink-muted">
      <FileText size={24} aria-hidden="true" />
      <span>{hasError ? 'Preview unavailable' : file.ext.toUpperCase() || 'FILE'}</span>
    </div>
  )
}
