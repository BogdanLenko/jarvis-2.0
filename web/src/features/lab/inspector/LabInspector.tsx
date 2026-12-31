import type { FC } from 'react'
import { PanelRightClose } from 'lucide-react'
import { CollapsibleSection, TruncatedText } from '@/components/ui'
import { CircuitInspectorContent } from '@/features/lab/inspector/CircuitInspectorContent'
import { PlotInspectorContent } from '@/features/lab/inspector/PlotInspectorContent'
import { SceneInspectorContent } from '@/features/lab/inspector/scene'
import type { IVideoExportOptions } from '@/features/lab/scene'
import { cn, useT } from '@/lib'
import type { ILabTab } from '@/store'

export interface ILabInspectorProps {
  activeTab: ILabTab | null
  onExportMp4: (options: IVideoExportOptions) => Promise<void>
  isExporting: boolean
  onCollapse: () => void
  className?: string
}

export const LabInspector: FC<ILabInspectorProps> = ({
  activeTab,
  onExportMp4,
  isExporting,
  onCollapse,
  className,
}) => {
  const { t } = useT()
  return (
    <aside className={cn('anim-panel-right-in flex w-72 shrink-0 flex-col overflow-hidden rounded-2xl border border-hairline bg-surface shadow-soft', className)}>
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-hairline px-4">
        <span className="text-sm font-semibold text-ink">{t('lab.inspector')}</span>
        <button
          type="button"
          onClick={onCollapse}
          aria-label={t('common.close')}
          className="hidden h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-2 hover:text-ink lg:flex"
        >
          <PanelRightClose size={16} aria-hidden="true" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto">
        {!activeTab ? (
          <div className="p-4 text-sm text-ink-muted">{t('lab.inspectorEmpty')}</div>
        ) : activeTab.kind === 'scene' ? (
          <SceneInspectorContent onExportMp4={onExportMp4} isExporting={isExporting} />
        ) : activeTab.kind === 'plot' ? (
          <PlotInspectorContent />
        ) : activeTab.kind === 'circuit' ? (
          <CircuitInspectorContent />
        ) : (
          <CollapsibleSection title={t('lab.fileProps')} defaultOpen>
            <div className="flex flex-col gap-2 text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-ink-muted">{t('lab.propName')}</span>
                <TruncatedText className="text-ink">{activeTab.title}</TruncatedText>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-ink-muted">{t('lab.propPath')}</span>
                <TruncatedText className="tabular-mono text-xs text-ink-secondary">{activeTab.path}</TruncatedText>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-ink-muted">{t('lab.propFormat')}</span>
                <span className="tabular-mono uppercase text-xs text-ink">{activeTab.ext || 'file'}</span>
              </div>
            </div>
          </CollapsibleSection>
        )}
      </div>
    </aside>
  )
}
