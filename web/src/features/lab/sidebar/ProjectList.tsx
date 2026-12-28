import { useState, type FC } from 'react'
import { FolderPlus, Plus } from 'lucide-react'
import { cn, useT } from '@/lib'
import type { IHubProject } from '@/store'

export interface IProjectListProps {
  projects: IHubProject[]
  activeSlug: string | null
  onSelect: (slug: string) => void
  onCreate: (name: string) => Promise<void>
}

export const ProjectList: FC<IProjectListProps> = ({ projects, activeSlug, onSelect, onCreate }) => {
  const { t } = useT()
  const [isAdding, setIsAdding] = useState(false)
  const [name, setName] = useState('')

  const handleSubmit = async (): Promise<void> => {
    const trimmed = name.trim()
    if (!trimmed) return
    await onCreate(trimmed)
    setName('')
    setIsAdding(false)
  }

  return (
    <div className="flex flex-col gap-2 p-3">
      <div className="flex items-center justify-between px-1 pb-1">
        <span className="text-sm font-semibold text-ink">{t('lab.projects')}</span>
        <button
          type="button"
          onClick={() => setIsAdding((prev) => !prev)}
          aria-label="Создать проект"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary hover:bg-surface-2 hover:text-ink"
        >
          <Plus size={16} aria-hidden="true" />
        </button>
      </div>
      {isAdding && (
        <form
          onSubmit={(event) => { event.preventDefault(); void handleSubmit() }}
          className="flex flex-col gap-2 rounded-xl border border-hairline bg-surface-2 p-2"
        >
          <input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={t('lab.projectName')}
            autoFocus
            className="h-8 rounded-lg border border-hairline bg-surface px-2 text-sm text-ink"
          />
          <button
            type="submit"
            className="inline-flex h-8 items-center justify-center gap-1 rounded-lg bg-slate text-sm font-medium text-surface"
          >
            <FolderPlus size={16} aria-hidden="true" />
            <span>{t('common.create')}</span>
          </button>
        </form>
      )}
      <div className="flex flex-col gap-1">
        {projects.map((project) => (
          <button
            key={project.slug}
            type="button"
            onClick={() => onSelect(project.slug)}
            className={cn(
              'flex flex-col gap-1 rounded-xl px-3 py-2 text-left transition-colors',
              project.slug === activeSlug ? 'bg-surface-2 text-ink' : 'text-ink-secondary hover:bg-surface-2/60 hover:text-ink',
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium truncate">{project.name}</span>
              <span className="text-xs tabular-mono text-ink-muted">{project.fileCount}</span>
            </div>
            {project.description && (
              <span className="text-xs text-ink-muted truncate">{project.description}</span>
            )}
          </button>
        ))}
      </div>
    </div>
  )
}
