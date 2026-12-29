import { useEffect, useRef, type FC } from 'react'
import { bootCaptureDriver } from '@/features/lab/capture/capture-engines'
import type { ICaptureBundle } from '@/features/lab/capture/capture-types'

export const SceneCaptureView: FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let dispose: (() => void) | undefined
    let cancelled = false
    window.__jarvisCaptureState = { status: 'loading' }

    void (async () => {
      try {
        const res = await fetch('/api/capture-bundle')
        if (!res.ok) throw new Error(`Bundle HTTP ${res.status}`)
        const bundle = (await res.json()) as ICaptureBundle
        document.documentElement.dataset.theme = bundle.theme ?? 'light'
        const booted = await bootCaptureDriver(canvas, bundle)
        if (cancelled) { booted.dispose(); return }
        dispose = booted.dispose
        window.__jarvisCaptureState = { status: 'ready', driver: booted.driver }
      } catch (err: unknown) {
        if (!cancelled) {
          window.__jarvisCaptureState = {
            status: 'error',
            error: err instanceof Error ? err.message : String(err),
          }
        }
      }
    })()

    return () => {
      cancelled = true
      dispose?.()
      delete window.__jarvisCaptureState
    }
  }, [])

  return (
    <div className="h-screen w-screen overflow-hidden bg-bg">
      <canvas ref={canvasRef} className="block" />
    </div>
  )
}
