import { useEffect, useRef, useState, type FC } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib'

export interface ICreateNamePopoverProps {
  anchor: { x: number; y: number } | null
  title: string
  placeholder: string
  submitLabel: string
  onSubmit: (name: string) => Promise<void> | void
  onClose: () => void
}

const EXIT_MS = 140
const POPOVER_W = 240
const POPOVER_H = 128

export const CreateNamePopover: FC<ICreateNamePopoverProps> = ({
  anchor, title, placeholder, submitLabel, onSubmit, onClose,
}) => {
  const ref = useRef<HTMLFormElement>(null)
  const [name, setName] = useState('')
  const [isRendered, setIsRendered] = useState(Boolean(anchor))
  const [lastAnchor, setLastAnchor] = useState<{ x: number; y: number } | null>(anchor)
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (anchor) {
      setLastAnchor(anchor)
      setName('')
      setIsRendered(true)
      return
    }
    if (!isRendered) return
    if (document.documentElement.dataset.lowPower === 'true') { setIsRendered(false); return }
    const timer = window.setTimeout(() => setIsRendered(false), EXIT_MS)
    return () => window.clearTimeout(timer)
  }, [anchor, isRendered])

  useEffect(() => {
    if (!anchor) return
    const onDown = (event: MouseEvent): void => {
      if (ref.current && !ref.current.contains(event.target as Node)) onClose()
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [anchor, onClose])

  if (!isRendered || !lastAnchor) return null

  const left = Math.max(8, Math.min(lastAnchor.x, window.innerWidth - POPOVER_W - 12))
  const top = Math.max(8, Math.min(lastAnchor.y, window.innerHeight - POPOVER_H - 12))

  const handleSubmit = async (): Promise<void> => {
    const trimmed = name.trim()
    if (!trimmed || isSubmitting) return
    setIsSubmitting(true)
    try {
      await onSubmit(trimmed)
      onClose()
    } finally {
      setIsSubmitting(false)
    }
  }

  return createPortal(
    <form
      ref={ref}
      role="dialog"
      aria-label={title}
      onSubmit={(event) => { event.preventDefault(); void handleSubmit() }}
      style={{ left, top, transformOrigin: 'top left' }}
      className={cn(
        'fixed z-50 flex w-60 flex-col gap-2 rounded-2xl p-3 apple-glass-menu',
        anchor ? 'apple-popover-in' : 'apple-popover-out pointer-events-none',
      )}
    >
      <span className="text-xs font-medium text-ink-secondary">{title}</span>
      <input
        type="text"
        value={name}
        autoFocus
        onChange={(event) => setName(event.target.value)}
        placeholder={placeholder}
        className="h-9 w-full rounded-xl bg-surface-2/75 px-3 text-sm text-ink placeholder:text-ink-muted focus:ring-1 focus:ring-slate"
      />
      <button
        type="submit"
        disabled={!name.trim() || isSubmitting}
        className="h-8 w-full rounded-xl bg-slate text-sm font-medium text-white hover:opacity-95 disabled:opacity-45"
      >
        {submitLabel}
      </button>
    </form>,
    document.body,
  )
}
