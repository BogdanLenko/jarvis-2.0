import type { FC } from 'react'
import { ExternalLink, Send, Trash2 } from 'lucide-react'
import { Badge, Button } from '@/components/ui'
import { FilePreviewMedia } from '@/features/files/preview/FilePreviewMedia'
import { useT } from '@/lib'
import type { IHubFileNode } from '@/store'

export interface IFilePreviewPaneProps {
  file: IHubFileNode | null
  onOpenInLab: (file: IHubFileNode) => void
  onSendTelegram: (file: IHubFileNode) => void
  onDelete: (file: IHubFileNode) => void
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export const FilePreviewPane: FC<IFilePreviewPaneProps> = ({ file, onOpenInLab, onSendTelegram, onDelete }) => {
  const { t, locale } = useT()
  if (!file) {
    return (
      <div className="flex h-full items-center justify-center rounded-xl bg-surface-2/35 p-6 text-center text-sm text-ink-muted">
        {t('files.pickAction')}
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden rounded-xl bg-surface-2/35 p-4">
      <div className="flex shrink-0 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={file.kind === 'scene' ? 'slate' : file.kind === 'plot' ? 'teal' : 'neutral'}>
            {file.kind === 'scene' ? '3D SCENE' : file.ext.toUpperCase() || 'FILE'}
          </Badge>
          {file.project && <Badge>{file.project}</Badge>}
        </div>
        <h3 className="truncate text-sm font-semibold text-ink">{file.name}</h3>
        <div className="flex items-center justify-between gap-2 text-xs text-ink-muted tabular-mono">
          <span>{formatSize(file.size)}</span>
          <span className="truncate">{new Date(file.updatedAt).toLocaleDateString(locale)}</span>
        </div>
      </div>

      <FilePreviewMedia file={file} />

      <div className="flex shrink-0 flex-col gap-2 pt-1">
        <Button variant="primary" size="sm" onClick={() => onOpenInLab(file)}>
          <ExternalLink size={15} aria-hidden="true" />
          <span>{t('files.openInLab')}</span>
        </Button>
        <div className="grid grid-cols-2 gap-2">
          <Button size="sm" onClick={() => onSendTelegram(file)}>
            <Send size={15} aria-hidden="true" />
            <span className="truncate">{t('common.sendTg')}</span>
          </Button>
          <Button size="sm" variant="danger" onClick={() => onDelete(file)}>
            <Trash2 size={15} aria-hidden="true" />
            <span>{t('common.delete')}</span>
          </Button>
        </div>
      </div>
    </div>
  )
}
