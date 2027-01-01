import type { FC } from 'react'
import { CollapsibleSection, ToggleControl } from '@/components/ui'
import { VectorElementsRow } from '@/features/lab/inspector/scene/elements/VectorElementsRow'
import { useT } from '@/lib'
import { SCENE_ELEMENT_ITEMS, type TSceneElementId } from '@/store'

const EL_KEY_MAP = {
  grid: 'el.grid', frame: 'el.frame', strings: 'el.strings', knot: 'el.knot',
  bob: 'el.bob', shadow: 'el.shadow', trail: 'el.trail', vectors: 'el.vectors',
} as const

export interface ISceneElementsSectionProps {
  elements: Record<TSceneElementId, boolean>
  onChange: (id: TSceneElementId, visible: boolean) => void
}

export const SceneElementsSection: FC<ISceneElementsSectionProps> = ({ elements, onChange }) => {
  const { t } = useT()
  const visibleCount = SCENE_ELEMENT_ITEMS.filter((item) => elements[item.id]).length

  return (
    <CollapsibleSection title={t('lab.elements')} defaultOpen={false} badge={`${visibleCount}/${SCENE_ELEMENT_ITEMS.length}`}>
      {SCENE_ELEMENT_ITEMS.map((item) =>
        item.id === 'vectors' ? (
          <VectorElementsRow
            key={item.id}
            label={t(EL_KEY_MAP[item.id])}
            checked={elements[item.id]}
            onChange={(visible) => onChange(item.id, visible)}
          />
        ) : (
          <ToggleControl
            key={item.id}
            label={t(EL_KEY_MAP[item.id])}
            checked={elements[item.id]}
            onChange={(visible) => onChange(item.id, visible)}
          />
        ),
      )}
    </CollapsibleSection>
  )
}
