import { useState, type FC } from 'react'
import { MoreHorizontal, PanelLeftClose, Plus } from 'lucide-react'
import { TruncatedText } from '@/components/ui'
import { CreateNamePopover, ProjectContextMenu, type IProjectContextMenuState } from '@/features/lab/sidebar/menu'
import { cn, useT } from '@/lib'
import type { IHubProject } from '@/store'

export interface IProjectListProps {
  projects: IHubProject[]
  activeSlug: string | null
  onSelect: (slug: string) => void
  onCreate: (name: string) => Promise<void>
  onRename: (slug: string, newName: string) => Promise<void>
  onDelete: (slug: string) => Promise<void>
  onCollapse?: () => void
}

export const ProjectList: FC<IProjectListProps> = ({ projects, activeSlug, onSelect, onCreate, onRename, onDelete, onCollapse }) => {
  const { t } = useT()
  const [createAnchor, setCreateAnchor] = useState<{ x: number; y: number } | null>(null)
  const [menu, setMenu] = useState<IProjectContextMenuState | null>(null)
  const [renamingSlug, setRenamingSlug] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')

  const commitRename = (slug: string, origName: string): void => {
    const trimmed = renameDraft.trim()
    setRenamingSlug(null)
    if (trimmed && trimmed !== origName) void onRename(slug, trimmed)
  }

  return (
    <div className="flex flex-col gap-2 p-3">
      <div className="flex items-center justify-between px-1 pb-1">
        <span className="text-sm font-semibold text-ink">{t('lab.projects')}</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={(event) => { const rect = event.currentTarget.getBoundingClientRect(); setCreateAnchor((prev) => (prev ? null : { x: rect.left, y: rect.bottom + 6 })) }}
            aria-label={t('lab.projectName')}
            title={t('lab.projectName')}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary hover:bg-surface-2 hover:text-ink"
          >
            <Plus size={16} aria-hidden="true" />
          </button>
          {onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              aria-label="Свернуть панель файлов"
              className="hidden h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:text-ink lg:flex"
            >
              <PanelLeftClose size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-1">
        {projects.map((project) => {
          const isRenaming = renamingSlug === project.slug
          return (
            <div
              key={project.slug}
              onContextMenu={(event) => { event.preventDefault(); setMenu({ project, x: event.clientX, y: event.clientY }) }}
              className={cn(
                'group flex items-start gap-1 rounded-xl px-2 py-2 transition-colors',
                project.slug === activeSlug ? 'bg-surface-2 text-ink' : 'text-ink-secondary hover:bg-surface-2/60 hover:text-ink',
              )}
            >
              {isRenaming ? (
                <form
                  onSubmit={(event) => { event.preventDefault(); commitRename(project.slug, project.name) }}
                  className="flex min-w-0 flex-1 items-center gap-1 px-1"
                >
                  <input
                    type="text" value={renameDraft} autoFocus
                    onChange={(event) => setRenameDraft(event.target.value)}
                    onBlur={() => commitRename(project.slug, project.name)}
                    onKeyDown={(event) => { if (event.key === 'Escape') setRenamingSlug(null) }}
                    className="h-8 min-w-0 flex-1 rounded-lg border border-slate bg-surface px-2 text-sm text-ink"
                  />
                </form>
              ) : (
                <button type="button" onClick={() => onSelect(project.slug)} className="flex min-w-0 flex-1 flex-col gap-1 px-1 text-left">
                  <div className="flex items-center justify-between gap-2">
                    <TruncatedText className="text-sm font-medium">{project.name}</TruncatedText>
                    <span className="shrink-0 text-xs tabular-mono text-ink-muted">{project.fileCount}</span>
                  </div>
                  {project.description && <TruncatedText className="text-xs text-ink-muted">{project.description}</TruncatedText>}
                </button>
              )}
              {!isRenaming && (
                <button
                  type="button"
                  aria-label={t('lab.projectActions')}
                  onClick={(event) => {
                    event.stopPropagation()
                    const rect = event.currentTarget.getBoundingClientRect()
                    setMenu({ project, x: rect.right, y: rect.bottom + 4 })
                  }}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-muted opacity-70 hover:bg-surface-2 hover:text-ink focus:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                >
                  <MoreHorizontal size={16} aria-hidden="true" />
                </button>
              )}
            </div>
          )
        })}
      </div>
      <CreateNamePopover
        anchor={createAnchor}
        title={t('lab.projectName')}
        placeholder={t('lab.projectName')}
        submitLabel={t('common.create')}
        onSubmit={onCreate}
        onClose={() => setCreateAnchor(null)}
      />
      <ProjectContextMenu
        menu={menu}
        onClose={() => setMenu(null)}
        onRename={(project) => { setRenamingSlug(project.slug); setRenameDraft(project.name) }}
        onDelete={(project) => { void onDelete(project.slug) }}
      />
    </div>
  )
}
