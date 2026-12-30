import { useState, type FC } from 'react'
import { Eraser, Film } from 'lucide-react'
import { Button, CollapsibleSection, SliderControl, ToggleControl } from '@/components/ui'
import { MathSymbol } from '@/features/lab/inspector/scene/MathSymbol'
import { SceneVideoExportPanel } from '@/features/lab/inspector/scene/SceneVideoExportPanel'
import type { IVideoExportOptions } from '@/features/lab/scene/scene-export'
import { useT } from '@/lib'
import { SCENE_ELEMENT_ITEMS, useWorkspaceStore } from '@/store'

const EL_KEY_MAP = {
  grid: 'el.grid', frame: 'el.frame', strings: 'el.strings', knot: 'el.knot',
  bob: 'el.bob', shadow: 'el.shadow', trail: 'el.trail', vectors: 'el.vectors',
} as const

export interface ISceneInspectorContentProps {
  onExportMp4: (options: IVideoExportOptions) => Promise<void>
  isExporting: boolean
}

export const SceneInspectorContent: FC<ISceneInspectorContentProps> = ({
  onExportMp4,
  isExporting,
}) => {
  const { t } = useT()
  const [isVideoExportOpen, setIsVideoExportOpen] = useState(false)
  const manifest = useWorkspaceStore((state) => state.sceneManifest)
  const params = useWorkspaceStore((state) => state.sceneParams)
  const telemetry = useWorkspaceStore((state) => state.sceneTelemetry)
  const elements = useWorkspaceStore((state) => state.sceneElements)
  const keepFullTrail = useWorkspaceStore((state) => state.keepFullTrail)
  const trailSeconds = useWorkspaceStore((state) => state.trailSeconds)
  const setSceneParam = useWorkspaceStore((state) => state.setSceneParam)
  const setSceneElement = useWorkspaceStore((state) => state.setSceneElement)
  const setKeepFullTrail = useWorkspaceStore((state) => state.setKeepFullTrail)
  const setTrailSeconds = useWorkspaceStore((state) => state.setTrailSeconds)
  const triggerClearTrail = useWorkspaceStore((state) => state.triggerClearTrail)

  if (!manifest) {
    return <div className="p-4 text-sm text-ink-muted">{t('lab.pickFile')}</div>
  }

  if (isVideoExportOpen) {
    return (
      <SceneVideoExportPanel
        isExporting={isExporting}
        onBack={() => setIsVideoExportOpen(false)}
        onExport={(options) => {
          void onExportMp4(options).finally(() => setIsVideoExportOpen(false))
        }}
      />
    )
  }

  const vars: Array<{ label: string; value: string }> = [
    { label: 't', value: `${telemetry.t.toFixed(2)} s` },
    { label: 'E', value: `${(telemetry.ek + telemetry.ep).toFixed(2)} J` },
    { label: 'x(t)', value: `${telemetry.x.toFixed(3)} m` },
    { label: 'z(t)', value: `${telemetry.z.toFixed(3)} m` },
    { label: 'v_x', value: `${telemetry.vx.toFixed(2)} m/s` },
    { label: 'v_y', value: `${telemetry.vy.toFixed(2)} m/s` },
    { label: 'v_z', value: `${telemetry.vz.toFixed(2)} m/s` },
    { label: 'θ_max', value: `${telemetry.maxAngleDeg.toFixed(1)}°` },
    { label: 'E_k', value: `${telemetry.ek.toFixed(2)} J` },
    { label: 'E_p', value: `${telemetry.ep.toFixed(2)} J` },
    { label: 'L_x', value: `${telemetry.lx.toFixed(2)} m` },
    { label: 'L_z', value: `${telemetry.lz.toFixed(2)} m` },
  ]

  const visibleCount = SCENE_ELEMENT_ITEMS.filter((item) => elements[item.id]).length

  return (
    <div className="flex flex-col">
      <CollapsibleSection title={t('lab.parameters')} defaultOpen badge={String(manifest.params.length)}>
        {manifest.params.map((spec) => (
          <SliderControl key={spec.id} label={spec.label} value={params[spec.id] ?? spec.value} min={spec.min} max={spec.max} step={spec.step} unit={spec.unit} accent={spec.accent} onChange={(value) => setSceneParam(spec.id, value)} />
        ))}
      </CollapsibleSection>

      <CollapsibleSection title={t('lab.variables')} defaultOpen>
        <div className="grid grid-cols-2 gap-2">
          {vars.map((item) => (
            <div key={item.label} className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2 text-xs">
              <span className="tabular-mono text-ink-muted"><MathSymbol text={item.label} /></span>
              <span className="tabular-mono text-ink">{item.value}</span>
            </div>
          ))}
        </div>
      </CollapsibleSection>

      <CollapsibleSection title={t('lab.elements')} defaultOpen={false} badge={`${visibleCount}/${SCENE_ELEMENT_ITEMS.length}`}>
        {SCENE_ELEMENT_ITEMS.map((item) => (
          <ToggleControl key={item.id} label={t(EL_KEY_MAP[item.id])} checked={elements[item.id]} onChange={(visible) => setSceneElement(item.id, visible)} />
        ))}
      </CollapsibleSection>

      <CollapsibleSection title={t('lab.trajectory')} defaultOpen={false}>
        <ToggleControl label={t('lab.keepFullTrail')} checked={keepFullTrail} onChange={setKeepFullTrail} />
        {!keepFullTrail && (
          <SliderControl label={t('lab.trailSeconds')} value={trailSeconds} min={2} max={60} step={1} unit="s" accent="slate" onChange={setTrailSeconds} />
        )}
        <Button size="sm" variant="ghost" onClick={triggerClearTrail}>
          <Eraser size={14} aria-hidden="true" />
          <span>{t('lab.clearTrail')}</span>
        </Button>
      </CollapsibleSection>

      <div className="border-t border-hairline p-4">
        <Button size="sm" variant="default" className="w-full" onClick={() => setIsVideoExportOpen(true)}>
          <Film size={16} aria-hidden="true" />
          <span>{t('lab.exportVideo')}</span>
        </Button>
      </div>
    </div>
  )
}
