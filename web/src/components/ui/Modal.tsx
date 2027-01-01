import { useEffect, useState, type FC, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { cn } from '@/lib'

export interface IModalProps {
  isOpen: boolean
  title: string
  onClose: () => void
  size?: 'md' | 'lg' | 'xl'
  hideHeader?: boolean
  children: ReactNode
}

const EXIT_MS = 110

export const Modal: FC<IModalProps> = ({
  isOpen,
  title,
  onClose,
  size = 'lg',
  hideHeader = false,
  children,
}) => {
  const [shouldRender, setShouldRender] = useState(isOpen)
  const [isClosing, setIsClosing] = useState(false)

  useEffect(() => {
    if (isOpen) {
      setShouldRender(true)
      setIsClosing(false)
      return
    }
    if (!shouldRender) return
    if (document.documentElement.dataset.lowPower === 'true') {
      setShouldRender(false)
      setIsClosing(false)
      return
    }
    setIsClosing(true)
    const timer = window.setTimeout(() => {
      setShouldRender(false)
      setIsClosing(false)
    }, EXIT_MS)
    return () => window.clearTimeout(timer)
  }, [isOpen, shouldRender])

  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, onClose])

  if (!shouldRender) return null

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className={cn(
        'fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6',
        isClosing ? 'anim-fade-out pointer-events-none' : 'anim-fade-in',
      )}
      style={{ backgroundColor: 'var(--backdrop)', backdropFilter: 'blur(6px)' }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className={cn(
          'flex w-full flex-col overflow-hidden rounded-2xl bg-surface/95 shadow-float backdrop-blur-xl max-h-full',
          isClosing ? 'anim-modal-out' : 'anim-modal-in',
          size === 'md' && 'max-w-xl',
          size === 'lg' && 'max-w-4xl',
          size === 'xl' && 'max-w-6xl',
        )}
      >
        {!hideHeader && (
          <header className="flex h-14 shrink-0 items-center justify-between px-6">
            <h2 className="text-base font-semibold text-ink">{title}</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть окно"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary hover:bg-surface-2 hover:text-ink"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </header>
        )}
        <div className="smooth-scroll min-h-0 flex-1 overflow-auto">{children}</div>
      </div>
    </div>,
    document.body,
  )
}
