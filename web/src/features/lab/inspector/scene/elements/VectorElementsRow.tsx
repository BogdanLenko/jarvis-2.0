import { useState, type FC } from 'react'
import { ChevronRight } from 'lucide-react'
import { MathSymbol } from '@/components/ui'
import { VectorSwitch } from '@/features/lab/inspector/scene/elements/VectorSwitch'
import { cn, useT } from '@/lib'
import { useSceneVectorsStore } from '@/store'

export interface IVectorElementsRowProps {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}

export const VectorElementsRow: FC<IVectorElementsRowProps> = ({ label, checked, onChange }) => {
  const { t } = useT()
  const [isExpanded, setIsExpanded] = useState(false)
  const vectors = useSceneVectorsStore((state) => state.vectors)
  const hiddenIds = useSceneVectorsStore((state) => state.hiddenIds)
  const showLabels = useSceneVectorsStore((state) => state.showLabels)
  const showValues = useSceneVectorsStore((state) => state.showValues)
  const setVectorVisible = useSceneVectorsStore((state) => state.setVectorVisible)
  const setShowLabels = useSceneVectorsStore((state) => state.setShowLabels)
  const setShowValues = useSceneVectorsStore((state) => state.setShowValues)

  const visibleCount = checked ? vectors.filter((vec) => !hiddenIds[vec.id]).length : 0

  return (
    <div className="flex flex-col">
      <div className="flex w-full items-center justify-between gap-2 py-1">
        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          aria-expanded={isExpanded}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-sm text-ink-secondary hover:text-ink"
        >
          <ChevronRight size={14} aria-hidden="true" className={cn('shrink-0 text-ink-muted transition-transform duration-200', isExpanded && 'rotate-90')} />
          <span className="truncate">{label}</span>
          {vectors.length > 0 && (
            <span className="shrink-0 tabular-mono text-xs text-ink-muted">{visibleCount}/{vectors.length}</span>
          )}
        </button>
        <VectorSwitch checked={checked} label={label} size="md" onToggle={() => onChange(!checked)} />
      </div>

      <div className="collapse-body" data-open={isExpanded}>
        <div className="collapse-inner">
          <div className="mt-1 ml-2 flex flex-col gap-1.5 border-l border-hairline pl-3 pb-1">
            {vectors.length === 0 ? (
              <span className="py-1 text-xs text-ink-muted">{t('el.noVectors')}</span>
            ) : (
              vectors.map((vec) => {
                const isItemOn = checked && !hiddenIds[vec.id]
                return (
                  <div key={vec.id} className="flex items-center justify-between gap-2 py-0.5">
                    <span className="flex min-w-0 items-center gap-2 text-xs text-ink-secondary">
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: vec.color }} aria-hidden="true" />
                      <span className="truncate"><MathSymbol text={vec.label} /></span>
                    </span>
                    <VectorSwitch
                      checked={isItemOn}
                      label={vec.label}
                      onToggle={() => {
                        const next = !isItemOn
                        setVectorVisible(vec.id, next)
                        if (next && !checked) onChange(true)
                      }}
                    />
                  </div>
                )
              })
            )}

            <div className="mt-1 flex flex-col gap-1.5 border-t border-hairline pt-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-ink-secondary">{t('el.vectorLabels')}</span>
                <VectorSwitch checked={showLabels} label={t('el.vectorLabels')} onToggle={() => setShowLabels(!showLabels)} />
              </div>
              <div className={cn('flex items-center justify-between gap-2', !showLabels && 'opacity-45')}>
                <span className="text-xs text-ink-secondary">{t('el.vectorValues')}</span>
                <VectorSwitch checked={showValues} label={t('el.vectorValues')} onToggle={() => setShowValues(!showValues)} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
