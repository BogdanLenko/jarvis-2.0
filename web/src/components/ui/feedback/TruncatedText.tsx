import { useEffect, useRef, useState, type CSSProperties, type FC, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib'

export interface ITruncatedTextProps {
  children: ReactNode
  className?: string
  delayMs?: number
}

interface IRevealState {
  phase: 'open' | 'closing'
  style: CSSProperties
}

const DEFAULT_DWELL_MS = 1000
const EXIT_DURATION_MS = 150

function isOverflowing(el: HTMLElement | null): boolean {
  return Boolean(el && el.scrollWidth > el.clientWidth + 1)
}

function computeRevealStyle(el: HTMLElement): CSSProperties {
  const rect = el.getBoundingClientRect()
  const top = Math.max(8, Math.min(window.innerHeight - 40, rect.top - 5))
  const isRightSide = rect.left > window.innerWidth * 0.55
  const computed = getComputedStyle(el)
  const horizontal = isRightSide
    ? { right: Math.max(12, window.innerWidth - rect.right - 8), transformOrigin: 'right center' }
    : { left: Math.max(12, rect.left - 10), transformOrigin: 'left center' }
  return {
    top,
    ...horizontal,
    fontSize: computed.fontSize,
    fontWeight: computed.fontWeight,
    fontFamily: computed.fontFamily,
  }
}

export const TruncatedText: FC<ITruncatedTextProps> = ({
  children,
  className,
  delayMs = DEFAULT_DWELL_MS,
}) => {
  const spanRef = useRef<HTMLSpanElement | null>(null)
  const dwellTimerRef = useRef<number | null>(null)
  const exitTimerRef = useRef<number | null>(null)
  const [reveal, setReveal] = useState<IRevealState | null>(null)

  const clearDwell = (): void => {
    if (dwellTimerRef.current !== null) {
      window.clearTimeout(dwellTimerRef.current)
      dwellTimerRef.current = null
    }
  }

  const clearExit = (): void => {
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current)
      exitTimerRef.current = null
    }
  }

  const beginClose = (): void => {
    clearDwell()
    setReveal((prev) => {
      if (!prev || prev.phase === 'closing') return prev
      clearExit()
      exitTimerRef.current = window.setTimeout(() => {
        exitTimerRef.current = null
        setReveal(null)
      }, EXIT_DURATION_MS)
      return { ...prev, phase: 'closing' }
    })
  }

  const scheduleOpen = (): void => {
    clearDwell()
    clearExit()
    if (!isOverflowing(spanRef.current)) return
    dwellTimerRef.current = window.setTimeout(() => {
      dwellTimerRef.current = null
      const el = spanRef.current
      if (!el || !isOverflowing(el)) return
      setReveal({ phase: 'open', style: computeRevealStyle(el) })
    }, delayMs)
  }

  useEffect(() => {
    if (!reveal) return
    const onDismiss = (): void => beginClose()
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') beginClose()
    }
    window.addEventListener('scroll', onDismiss, true)
    window.addEventListener('resize', onDismiss)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('scroll', onDismiss, true)
      window.removeEventListener('resize', onDismiss)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [reveal !== null])

  useEffect(() => () => { clearDwell(); clearExit() }, [])

  const isExpanded = reveal?.phase === 'open'

  return (
    <>
      <span
        ref={spanRef}
        onPointerEnter={(event) => { if (event.pointerType !== 'touch') scheduleOpen() }}
        onPointerLeave={beginClose}
        onPointerDown={beginClose}
        onFocus={scheduleOpen}
        onBlur={beginClose}
        className={cn('block min-w-0 truncate transition-opacity duration-150', isExpanded && 'opacity-0', className)}
      >
        {children}
      </span>
      {reveal && typeof document !== 'undefined' && createPortal(
        <div
          role="tooltip"
          style={reveal.style}
          className={cn('truncate-reveal-pill', reveal.phase === 'open' ? 'truncate-reveal-enter' : 'truncate-reveal-exit')}
        >
          {children}
        </div>,
        document.body,
      )}
    </>
  )
}
