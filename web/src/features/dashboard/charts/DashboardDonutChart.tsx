import { useState, type FC } from 'react'
import { useT } from '@/lib'

export interface IBreakdownItem { key: 'scene' | 'plot' | 'csv' | 'md' | 'pdf' | 'other'; count: number; accent: string }

const ACCENT_VAR: Record<string, string> = {
  slate: 'var(--slate)', teal: 'var(--teal)', sage: 'var(--sage)',
  amber: 'var(--amber)', coral: 'var(--coral)', plum: 'var(--plum)',
}
const CAT_LABEL: Record<IBreakdownItem['key'], string> = {
  scene: '.scene', plot: '.plot', csv: 'CSV', md: 'Markdown', pdf: 'PDF', other: 'Other',
}

export const DashboardDonutChart: FC<{
  items: IBreakdownItem[]
  totalFiles: number
  boardsCount: number
}> = ({ items, totalFiles, boardsCount }) => {
  const { t } = useT()
  const [hovered, setHovered] = useState<string | null>(null)
  const radius = 56
  const circ = 2 * Math.PI * radius
  const safeTotal = Math.max(1, items.reduce((acc, item) => acc + item.count, 0))

  let offset = 0
  const segments = items.map((item) => {
    const frac = item.count / safeTotal
    const dash = Math.max(0, frac * circ - 2)
    const seg = { ...item, dash, offset, pct: Math.round(frac * 100) }
    offset += frac * circ
    return seg
  })

  const active = segments.find((seg) => seg.key === hovered) ?? null

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-hairline bg-surface p-5 shadow-soft">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-ink">{t('dash.workspaceSplit')}</h2>
        <span className="tabular-mono text-xs text-ink-muted">{boardsCount} {t('board.boards').toLowerCase()}</span>
      </div>

      <div className="flex items-center justify-center py-2">
        <svg viewBox="0 0 160 160" className="h-40 w-40" role="img" aria-label={t('dash.workspaceSplit')}>
          <circle cx="80" cy="80" r={radius} fill="none" stroke="var(--surface-2)" strokeWidth="20" />
          {segments.map((seg) => (
            <circle
              key={seg.key}
              cx="80" cy="80" r={radius} fill="none"
              stroke={ACCENT_VAR[seg.accent] ?? 'var(--slate)'}
              strokeWidth={hovered === seg.key ? 24 : 20}
              strokeDasharray={`${seg.dash} ${circ}`}
              strokeDashoffset={-seg.offset}
              transform="rotate(-90 80 80)"
              className="cursor-pointer transition-all duration-150"
              onMouseEnter={() => setHovered(seg.key)}
              onMouseLeave={() => setHovered(null)}
            />
          ))}
          <text x="80" y="76" textAnchor="middle" fontSize="22" fontWeight="600" fill="var(--ink)" className="tabular-mono">
            {active ? active.count : totalFiles}
          </text>
          <text x="80" y="96" textAnchor="middle" fontSize="11" fill="var(--ink-muted)">
            {active ? `${CAT_LABEL[active.key]} · ${active.pct}%` : t('nav.files')}
          </text>
        </svg>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {segments.map((seg) => (
          <button
            key={seg.key}
            type="button"
            onMouseEnter={() => setHovered(seg.key)}
            onMouseLeave={() => setHovered(null)}
            className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2 text-xs transition-colors hover:bg-surface-2/80"
          >
            <span className="flex items-center gap-2 text-ink-secondary">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: ACCENT_VAR[seg.accent] ?? 'var(--slate)' }} aria-hidden="true" />
              <span>{CAT_LABEL[seg.key]}</span>
            </span>
            <span className="tabular-mono font-medium text-ink">{seg.count}</span>
          </button>
        ))}
      </div>
    </section>
  )
}
