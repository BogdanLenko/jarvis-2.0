import type { FC } from 'react'
import { ExternalLink, Send, Trash2 } from 'lucide-react'
import { Badge, Button } from '@/components/ui'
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
      <div className="flex h-full items-center justify-center p-6 text-center text-sm text-ink-muted">
        {t('files.pickAction')}
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col gap-4 p-5">
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <Badge tone={file.kind === 'scene' ? 'slate' : file.kind === 'plot' ? 'teal' : 'neutral'}>
            {file.kind === 'scene' ? '3D SCENE' : file.ext.toUpperCase() || 'FILE'}
          </Badge>
          {file.project && <Badge>{file.project}</Badge>}
        </div>
        <h3 className="text-base font-semibold text-ink break-words">{file.name}</h3>
        <p className="tabular-mono text-xs text-ink-muted break-all">{file.path}</p>
      </div>
      <div className="rounded-xl bg-surface-2 p-3 text-xs text-ink-secondary flex flex-col gap-1">
        <div className="flex justify-between">
          <span>{t('files.size')}</span>
          <span className="tabular-mono text-ink">{formatSize(file.size)}</span>
        </div>
        <div className="flex justify-between">
          <span>{t('files.updated')}</span>
          <span className="tabular-mono text-ink">{new Date(file.updatedAt).toLocaleString(locale)}</span>
        </div>
      </div>
      <div className="flex flex-col gap-2 mt-auto">
        <Button variant="primary" onClick={() => onOpenInLab(file)}>
          <ExternalLink size={16} aria-hidden="true" />
          <span>{t('files.openInLab')}</span>
        </Button>
        <Button onClick={() => onSendTelegram(file)}>
          <Send size={16} aria-hidden="true" />
          <span>{t('common.sendTg')}</span>
        </Button>
        <Button variant="danger" onClick={() => onDelete(file)}>
          <Trash2 size={16} aria-hidden="true" />
          <span>{t('common.delete')}</span>
        </Button>
      </div>
    </div>
  )
}
