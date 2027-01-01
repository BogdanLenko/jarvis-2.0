import { useLayoutEffect, useRef, useState, type FC } from 'react'
import { Box, GraduationCap, LayoutGrid } from 'lucide-react'
import { cn, useT, type TTranslationKey } from '@/lib'
import { useWorkspaceStore, WorkspaceTabEnum, type TWorkspaceTab } from '@/store'

const TABS: Array<{ id: TWorkspaceTab; key: TTranslationKey; icon: FC<{ size?: number }> }> = [
  { id: WorkspaceTabEnum.Lab, key: 'nav.lab', icon: Box },
  { id: WorkspaceTabEnum.Board, key: 'nav.board', icon: LayoutGrid },
  { id: WorkspaceTabEnum.Study, key: 'nav.study', icon: GraduationCap },
]

export const NavPill: FC = () => {
  const activeTab = useWorkspaceStore((state) => state.activeTab)
  const setActiveTab = useWorkspaceStore((state) => state.setActiveTab)
  const language = useWorkspaceStore((state) => state.language)
  const { t } = useT()
  const navRef = useRef<HTMLElement>(null)
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const [capsule, setCapsule] = useState<{ left: number; width: number; visible: boolean }>({ left: 0, width: 0, visible: false })

  useLayoutEffect(() => {
    const update = (): void => {
      const btn = btnRefs.current[activeTab]
      if (!btn) { setCapsule((prev) => (prev.visible ? { ...prev, visible: false } : prev)); return }
      setCapsule({ left: btn.offsetLeft, width: btn.offsetWidth, visible: true })
    }
    update()
    const nav = navRef.current
    if (!nav || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(update)
    ro.observe(nav)
    return () => ro.disconnect()
  }, [activeTab, language])

  return (
    <nav
      ref={navRef}
      aria-label="Primary navigation"
      className="relative inline-flex min-w-0 max-w-full items-center gap-0.5 overflow-x-auto rounded-full bg-surface/90 p-1 shadow-soft backdrop-blur-md sm:gap-1"
    >
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute top-1 bottom-1 left-0 rounded-full bg-surface-2 shadow-soft',
          capsule.visible ? 'opacity-100' : 'opacity-0',
        )}
        style={{
          width: capsule.width,
          transform: `translateX(${capsule.left}px)`,
          transition: 'transform 220ms var(--ease-editorial), width 220ms var(--ease-editorial), opacity 160ms var(--ease-editorial)',
        }}
      />
      {TABS.map((tab) => {
        const Icon = tab.icon
        const isActive = activeTab === tab.id
        return (
          <button
            key={tab.id}
            ref={(el) => { btnRefs.current[tab.id] = el }}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            aria-current={isActive ? 'page' : undefined}
            className={cn(
              'relative z-10 inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-2.5 text-xs font-medium whitespace-nowrap sm:px-3.5 md:gap-2 md:px-4 md:text-sm',
              isActive ? 'text-ink' : 'text-ink-secondary hover:text-ink',
            )}
          >
            <Icon size={15} />
            <span>{t(tab.key)}</span>
          </button>
        )
      })}
    </nav>
  )
}
