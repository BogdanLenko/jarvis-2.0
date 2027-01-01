import { useEffect, useState, type FC } from 'react'
import { FileText, FolderKanban, Search, X } from 'lucide-react'
import { apiClient, useT } from '@/lib'
import type { IHubFileNode, IHubProject } from '@/store'

export interface IBoardResourcePickerProps {
  mode: 'file' | 'project'
  onClose: () => void
  onPickFile: (file: IHubFileNode) => void
  onPickProject: (project: IHubProject) => void
}

export const BoardResourcePicker: FC<IBoardResourcePickerProps> = ({
  mode,
  onClose,
  onPickFile,
  onPickProject,
}) => {
  const { t } = useT()
  const [query, setQuery] = useState('')
  const [files, setFiles] = useState<IHubFileNode[]>([])
  const [projects, setProjects] = useState<IHubProject[]>([])
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    setIsLoading(true)
    if (mode === 'file') {
      apiClient.get<{ files: IHubFileNode[] }>('/api/files/all')
        .then((res) => setFiles(res.files))
        .finally(() => setIsLoading(false))
    } else {
      apiClient.get<{ projects: IHubProject[] }>('/api/projects')
        .then((res) => setProjects(res.projects))
        .finally(() => setIsLoading(false))
    }
  }, [mode])

  const needle = query.trim().toLowerCase()
  const filteredFiles = files.filter((file) => `${file.name} ${file.project ?? ''} ${file.path}`.toLowerCase().includes(needle))
  const filteredProjects = projects.filter((project) => `${project.name} ${project.description} ${project.slug}`.toLowerCase().includes(needle))

  return (
    <div
      className="anim-pop-in absolute bottom-20 left-1/2 z-30 flex w-80 max-w-full -translate-x-1/2 flex-col overflow-hidden rounded-2xl border border-hairline-strong bg-surface shadow-float"
      onPointerDown={(event) => event.stopPropagation()}
      onWheel={(event) => event.stopPropagation()}
    >
      <div className="flex items-center justify-between border-b border-hairline px-4 py-3">
        <span className="text-sm font-semibold text-ink">
          {mode === 'file' ? t('board.pickFile') : t('board.pickProject')}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть меню"
          className="flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-2 hover:text-ink"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      <div className="p-3 pb-2">
        <div className="relative">
          <Search size={14} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('common.search')}
            autoFocus
            className="h-9 w-full rounded-xl border border-hairline bg-surface-2 pl-9 pr-3 text-sm text-ink"
          />
        </div>
      </div>
      <div className="smooth-scroll max-h-64 overflow-y-auto px-2 pb-2">
        {isLoading ? (
          <div className="p-4 text-center text-sm text-ink-muted">{t('common.loading')}</div>
        ) : mode === 'file' ? (
          filteredFiles.length === 0 ? (
            <div className="p-4 text-center text-sm text-ink-muted">{t('board.noFiles')}</div>
          ) : (
            filteredFiles.map((file) => (
              <button
                key={`${file.project ?? 'global'}:${file.path}`}
                type="button"
                onClick={() => onPickFile(file)}
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-ink-secondary hover:bg-surface-2 hover:text-ink"
              >
                <FileText size={16} className="shrink-0 text-sage" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-ink">{file.name}</div>
                  <div className="truncate text-xs text-ink-muted">{file.project} · {file.path}</div>
                </div>
              </button>
            ))
          )
        ) : filteredProjects.length === 0 ? (
          <div className="p-4 text-center text-sm text-ink-muted">{t('board.noProjects')}</div>
        ) : (
          filteredProjects.map((project) => (
            <button
              key={project.slug}
              type="button"
              onClick={() => onPickProject(project)}
              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-ink-secondary hover:bg-surface-2 hover:text-ink"
            >
              <FolderKanban size={16} className="shrink-0 text-slate" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium text-ink">{project.name}</div>
                <div className="truncate text-xs text-ink-muted">{project.description || `${project.fileCount} файлов`}</div>
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  )
}
