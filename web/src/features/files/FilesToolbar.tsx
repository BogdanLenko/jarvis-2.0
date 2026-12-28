import { useRef, type FC } from 'react'
import { Search, Upload } from 'lucide-react'
import { Button } from '@/components/ui'
import { useT } from '@/lib'

export interface IFilesToolbarProps {
  query: string
  onChangeQuery: (value: string) => void
  onUpload: (file: File) => void
}

export const FilesToolbar: FC<IFilesToolbarProps> = ({ query, onChangeQuery, onUpload }) => {
  const { t } = useT()
  const inputRef = useRef<HTMLInputElement>(null)

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline px-4 py-3">
      <div className="relative min-w-48 flex-1 max-w-sm">
        <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
        <input
          type="search"
          value={query}
          onChange={(event) => onChangeQuery(event.target.value)}
          placeholder={t('files.searchAll')}
          className="h-9 w-full rounded-xl border border-hairline bg-surface-2 pl-9 pr-3 text-sm text-ink"
        />
      </div>
      <Button size="sm" variant="primary" onClick={() => inputRef.current?.click()}>
        <Upload size={16} aria-hidden="true" />
        <span>{t('common.upload')}</span>
      </Button>
      <input
        ref={inputRef}
        type="file"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0]
          if (file) onUpload(file)
          event.target.value = ''
        }}
      />
    </div>
  )
}
