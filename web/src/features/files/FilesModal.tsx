import { useCallback, useEffect, useState, type FC } from 'react'
import { FileText } from 'lucide-react'
import { Modal } from '@/components/ui'
import { FilePreviewPane } from '@/features/files/FilePreviewPane'
import { FilesToolbar } from '@/features/files/FilesToolbar'
import { apiClient, cn, useT } from '@/lib'
import { useWorkspaceStore, type IHubFileNode } from '@/store'

export const FilesModal: FC = () => {
  const { t } = useT()
  const isOpen = useWorkspaceStore((state) => state.isFilesOpen)
  const activeProject = useWorkspaceStore((state) => state.activeProject)
  const setFilesOpen = useWorkspaceStore((state) => state.setFilesOpen)
  const openLabTab = useWorkspaceStore((state) => state.openLabTab)
  const pushToast = useWorkspaceStore((state) => state.pushToast)

  const [files, setFiles] = useState<IHubFileNode[]>([])
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<IHubFileNode | null>(null)
  const [isLoading, setIsLoading] = useState(false)

  const refresh = useCallback(async () => {
    setIsLoading(true)
    try {
      const data = await apiClient.get<{ files: IHubFileNode[] }>('/api/files/all')
      setFiles(data.files)
    } catch (err: unknown) {
      pushToast({ tone: 'error', message: err instanceof Error ? err.message : 'Ошибка загрузки файлов' })
    } finally {
      setIsLoading(false)
    }
  }, [pushToast])

  useEffect(() => { if (isOpen) void refresh() }, [isOpen, refresh])

  const filtered = files.filter((file) =>
    `${file.name} ${file.path} ${file.project ?? ''}`.toLowerCase().includes(query.trim().toLowerCase()),
  )

  return (
    <Modal isOpen={isOpen} title={t('files.title')} onClose={() => setFilesOpen(false)} size="xl">
      <div className="flex h-full min-h-96 flex-col">
        <FilesToolbar
          query={query}
          onChangeQuery={setQuery}
          onUpload={async (file) => {
            const targetProject = activeProject ?? 'blackburn-pendulum'
            const form = new FormData()
            form.append('project', targetProject)
            form.append('file', file)
            await apiClient.post('/api/files/upload', form)
            pushToast({ tone: 'success', message: `Загружено в ${targetProject}` })
            await refresh()
          }}
        />
        <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-3">
          <div className="overflow-y-auto border-b border-hairline p-3 md:col-span-2 md:border-b-0 md:border-r">
            {isLoading ? (
              <div className="p-6 text-sm text-ink-muted">Загрузка…</div>
            ) : filtered.length === 0 ? (
              <div className="p-6 text-sm text-ink-muted">Ничего не найдено</div>
            ) : (
              <div className="flex flex-col gap-1">
                {filtered.map((file) => {
                  const key = `${file.project ?? 'global'}:${file.path}`
                  const isActive = selected && `${selected.project ?? 'global'}:${selected.path}` === key
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSelected(file)}
                      className={cn(
                        'flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm',
                        isActive ? 'bg-slate-soft text-slate font-medium' : 'text-ink-secondary hover:bg-surface-2 hover:text-ink',
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <FileText size={16} className="shrink-0" aria-hidden="true" />
                        <span className="truncate">{file.name}</span>
                      </div>
                      <span className="shrink-0 text-xs text-ink-muted">{file.project}</span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
          <FilePreviewPane
            file={selected}
            onOpenInLab={(file) => openLabTab({
              id: `${file.project ?? 'global'}:${file.path}`, title: file.name, kind: file.kind,
              ext: file.ext, scope: file.scope, project: file.project, path: file.path,
            })}
            onSendTelegram={async (file) => {
              try {
                await apiClient.post('/api/files/send-telegram', { scope: file.scope, project: file.project, path: file.path })
                pushToast({ tone: 'success', message: 'Отправлено в Telegram' })
              } catch (err: unknown) {
                pushToast({ tone: 'error', message: err instanceof Error ? err.message : 'Бот не подключён' })
              }
            }}
            onDelete={async (file) => {
              await apiClient.delete('/api/files', { scope: file.scope, project: file.project, path: file.path })
              setSelected(null)
              pushToast({ tone: 'info', message: `Удалено: ${file.name}` })
              await refresh()
            }}
          />
        </div>
      </div>
    </Modal>
  )
}
