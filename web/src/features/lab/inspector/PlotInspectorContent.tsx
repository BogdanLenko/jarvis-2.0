import type { FC } from 'react'
import { CollapsibleSection, SliderControl } from '@/components/ui'
import { useT } from '@/lib'
import { useWorkspaceStore } from '@/store'

export const PlotInspectorContent: FC = () => {
  const { t } = useT()
  const specs = useWorkspaceStore((state) => state.plotParamSpecs)
  const values = useWorkspaceStore((state) => state.plotParams)
  const setPlotParam = useWorkspaceStore((state) => state.setPlotParam)

  return (
    <div className="flex flex-col">
      <CollapsibleSection title={t('lab.plotParams')} defaultOpen badge={String(specs.length)}>
        {specs.length === 0 ? (
          <p className="text-sm text-ink-muted">{t('lab.noPlotParams')}</p>
        ) : (
          specs.map((spec) => (
            <SliderControl
              key={spec.id}
              label={spec.label}
              value={values[spec.id] ?? spec.value}
              min={spec.min}
              max={spec.max}
              step={spec.step}
              unit={spec.unit}
              accent={spec.accent}
              onChange={(value) => setPlotParam(spec.id, value)}
            />
          ))
        )}
      </CollapsibleSection>
    </div>
  )
}
