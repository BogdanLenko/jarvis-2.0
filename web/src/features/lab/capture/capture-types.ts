import type { ISceneManifest } from '@/store'

export interface ICaptureBundle {
  manifest: ISceneManifest
  compiledJs?: string
  state?: Record<string, number | boolean | string>
  params?: Record<string, number>
  theme?: 'light' | 'dark'
  width: number
  height: number
  atSec: number
  camera?: { position?: [number, number, number]; target?: [number, number, number] }
}

export interface ICaptureDriver {
  advance(dt: number): string
  info(): { width: number; height: number; simT: number }
}

export interface ICaptureWindowState {
  status: 'loading' | 'ready' | 'error'
  error?: string
  driver?: ICaptureDriver
}

declare global {
  interface Window {
    __jarvisCaptureState?: ICaptureWindowState
  }
}
