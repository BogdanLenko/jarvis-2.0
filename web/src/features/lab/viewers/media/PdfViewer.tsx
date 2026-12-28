import type { FC } from 'react'
import { ExternalLink, Send } from 'lucide-react'
import { Button } from '@/components/ui'
import { useT } from '@/lib'

export interface IPdfViewerProps {
  url: string
  fileName: string
  onSendTelegram: () => void
}

export const PdfViewer: FC<IPdfViewerProps> = ({ url, fileName, onSendTelegram }) => {
  const { t } = useT()
  return (
    <div className="flex h-full flex-col gap-3 p-6 overflow-hidden">
      <div className="flex items-center justify-between gap-2">
        <h2 className="truncate text-base font-semibold text-ink">{fileName}</h2>
        <div className="flex items-center gap-2">
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-8 items-center gap-1 rounded-xl border border-hairline bg-surface px-3 text-sm text-ink-secondary hover:text-ink"
          >
            <ExternalLink size={16} aria-hidden="true" />
            <span>{t('common.open')}</span>
          </a>
          <Button size="sm" onClick={onSendTelegram}>
            <Send size={16} aria-hidden="true" />
            <span>{t('common.sendTg')}</span>
          </Button>
        </div>
      </div>
      <iframe
        title={fileName}
        src={url}
        className="min-h-0 flex-1 w-full rounded-2xl border border-hairline bg-surface shadow-soft"
      />
    </div>
  )
}
