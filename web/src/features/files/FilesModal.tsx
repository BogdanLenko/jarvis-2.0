import { useCallback, useEffect, useState, type FC } from 'react'
import { Activity, Box, FileCode2, FileSpreadsheet, FileText, Film, Folder, Image as ImageIcon, Zap } from 'lucide-react'
import { Modal, TruncatedText } from '@/components/ui'
import { FilePreviewPane } from '@/features/files/preview'
import { FilesToolbar } from '@/features/files/FilesToolbar'
import { apiClient, cn, useT } from '@/lib'
import { useWorkspaceStore, type IHubFileNode } from '@/store'

function resolveFileIcon(file: IHubFileNode): { Icon: typeof FileText; tone: string } {
  const ext = (file.ext || '').toLowerCase()
  if (file.kind === 'scene') return { Icon: Box, tone: 'text-slate' }
  if (file.kind === 'plot') return { Icon: Activity, tone: 'text-teal' }
  if (file.kind === 'circuit') return { Icon: Zap, tone: 'text-amber' }
  if (file.kind === 'folder') return { Icon: Folder, tone: 'text-amber' }
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'].includes(ext)) return { Icon: ImageIcon, tone: 'text-sage' }
  if (['mp4', 'webm', 'mov', 'mkv'].includes(ext)) return { Icon: Film, tone: 'text-plum' }
  if (['csv', 'tsv', 'xlsx', 'xls'].includes(ext)) return { Icon: FileSpreadsheet, tone: 'text-sage' }
  if (['ts', 'tsx', 'js', 'mjs', 'py', 'json', 'typ', 'sh'].includes(ext)) return { Icon: FileCode2, tone: 'text-teal' }
  return { Icon: FileText, tone: 'text-ink-muted' }
}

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
      <div className="flex flex-col overflow-hidden" style={{ height: 'min(76vh, 720px)' }}>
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
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-2 overflow-hidden p-2 md:grid-cols-5 md:gap-3 md:p-3">
          <div className="smooth-scroll min-h-0 overflow-y-auto rounded-xl bg-surface-2/40 p-2 md:col-span-3">
            {isLoading ? (
              <div className="p-6 text-sm text-ink-muted">Загрузка…</div>
            ) : filtered.length === 0 ? (
              <div className="p-6 text-sm text-ink-muted">Ничего не найдено</div>
            ) : (
              <div className="flex flex-col gap-1">
                {filtered.map((file) => {
                  const key = `${file.project ?? 'global'}:${file.path}`
                  const isActive = selected && `${selected.project ?? 'global'}:${selected.path}` === key
                  const { Icon, tone } = resolveFileIcon(file)
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSelected(file)}
                      className={cn(
                        'flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm',
                        isActive ? 'bg-surface-2/80 text-ink font-medium' : 'text-ink-secondary hover:bg-surface-2/60 hover:text-ink',
                      )}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <Icon size={16} className={cn('shrink-0', tone)} aria-hidden="true" />
                        <TruncatedText className="min-w-0 flex-1">{file.name}</TruncatedText>
                      </div>
                      <span className="shrink-0 text-xs text-ink-muted">{file.project}</span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
          <div className="min-h-0 overflow-hidden md:col-span-2">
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
      </div>
    </Modal>
  )
}
