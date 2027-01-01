import type { FC } from 'react'
import { Send } from 'lucide-react'
import { Button } from '@/components/ui'
import { useT } from '@/lib'

export interface IMediaViewerProps {
  url: string
  fileName: string
  ext: string
  onSendTelegram: () => void
}

export const MediaViewer: FC<IMediaViewerProps> = ({ url, fileName, ext, onSendTelegram }) => {
  const { t } = useT()
  const isVideo = ext === 'mp4' || ext === 'webm'

  return (
    <div className="flex h-full flex-col gap-3 p-6 overflow-hidden">
      <div className="flex items-center justify-between gap-2">
        <h2 className="truncate text-base font-semibold text-ink">{fileName}</h2>
        <Button size="sm" onClick={onSendTelegram}>
          <Send size={16} aria-hidden="true" />
          <span>{t('common.sendTg')}</span>
        </Button>
      </div>
      <div className="smooth-scroll flex min-h-0 flex-1 items-center justify-center rounded-2xl border border-hairline bg-surface p-4 shadow-soft overflow-auto">
        {isVideo ? (
          <video src={url} controls className="max-h-full max-w-full rounded-xl" />
        ) : (
          <img src={url} alt={fileName} className="max-h-full max-w-full rounded-xl object-contain" />
        )}
      </div>
    </div>
  )
}
