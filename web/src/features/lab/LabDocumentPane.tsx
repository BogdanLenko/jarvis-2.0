import { useEffect, useRef, useState, type FC } from 'react'
import { FolderOpen } from 'lucide-react'
import { EmptyState } from '@/components/ui'
import { ModelLogicTabView } from '@/features/lab/logic'
import { CircuitViewer, CodeViewer, CsvViewer, MarkdownViewer, MediaViewer, PdfViewer, PlotViewer } from '@/features/lab/viewers'
import { apiClient, buildRawFileUrl, useT } from '@/lib'
import { useWorkspaceStore, type ILabTab } from '@/store'

export interface ILabDocumentPaneProps {
  tab: ILabTab | null
  onSendTelegram: (tab: ILabTab) => void
}

export const LabDocumentPane: FC<ILabDocumentPaneProps> = ({
  tab,
  onSendTelegram,
}) => {
  const { t } = useT()
  const [content, setContent] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const loadedTabIdRef = useRef<string | null>(null)
  const pushToast = useWorkspaceStore((state) => state.pushToast)
  const filesRev = useWorkspaceStore((state) => state.syncRev.files)

  const isBinary = tab ? ['pdf', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'mp4', 'webm'].includes(tab.ext) : false

  useEffect(() => {
    if (!tab) return
    const isInitialLoad = loadedTabIdRef.current !== tab.id
    loadedTabIdRef.current = tab.id
    setError(null)
    if (tab.kind === 'logic' || tab.kind === 'scene' || isBinary) return
    if (isInitialLoad) setIsLoading(true)
    const params = new URLSearchParams({ scope: tab.scope, path: tab.path })
    if (tab.project) params.set('project', tab.project)
    apiClient.get<{ content: string }>(`/api/files/content?${params.toString()}`)
      .then((res) => setContent(res.content))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Не удалось открыть файл'))
      .finally(() => setIsLoading(false))
  }, [tab, isBinary, filesRev])

  const saveContent = async (next: string): Promise<void> => {
    if (!tab) return
    await apiClient.put('/api/files/content', { scope: tab.scope, project: tab.project, path: tab.path, content: next })
    setContent(next)
    pushToast({ tone: 'success', message: `Сохранено: ${tab.title}` })
  }

  if (!tab) {
    return (
      <EmptyState
        icon={<FolderOpen size={24} aria-hidden="true" />}
        title={t('lab.pickFile')}
        description={t('lab.pickFileHint')}
      />
    )
  }

  if (isLoading) return <div className="flex h-full items-center justify-center text-sm text-ink-muted">Загрузка…</div>
  if (error) return <div className="flex h-full items-center justify-center p-6 text-sm text-coral">{error}</div>

  if (tab.kind === 'logic') return <ModelLogicTabView key={tab.id} tab={tab} />
  if (tab.kind === 'plot') return <PlotViewer rawJson={content} tab={tab} />
  if (tab.kind === 'circuit') return <CircuitViewer key={tab.id} rawJson={content} onSave={saveContent} />
  if (tab.ext === 'csv') return <CsvViewer key={tab.id} content={content} fileName={tab.title} onSave={saveContent} />
  if (tab.ext === 'md') return <MarkdownViewer key={tab.id} initialContent={content} fileName={tab.title} onSave={saveContent} />
  if (tab.ext === 'pdf') return <PdfViewer url={buildRawFileUrl(tab.scope, tab.path, tab.project)} fileName={tab.title} onSendTelegram={() => onSendTelegram(tab)} />
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'mp4', 'webm'].includes(tab.ext)) {
    return <MediaViewer url={buildRawFileUrl(tab.scope, tab.path, tab.project)} fileName={tab.title} ext={tab.ext} onSendTelegram={() => onSendTelegram(tab)} />
  }
  return <CodeViewer key={tab.id} initialContent={content} fileName={tab.title} onSave={saveContent} />
}
