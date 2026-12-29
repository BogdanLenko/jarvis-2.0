import { apiClient } from '@/lib'

export type TVideoResolution = 'source' | '720p' | '1080p'

export interface IVideoExportOptions {
  durationSec: number
  fps: number
  resolution: TVideoResolution
}

export interface IExportResult {
  path: string
  sent: boolean
}

export async function exportCanvasPng(canvas: HTMLCanvasElement, project: string, baseName: string): Promise<IExportResult> {
  const dataUrl = canvas.toDataURL('image/png')
  const fileName = `${baseName}-${Date.now()}.png`
  const response = await apiClient.post<{ ok: boolean; path: string; sent: boolean }>('/api/lab/export-png', {
    project,
    fileName,
    dataUrl,
    sendToTelegram: false,
  })
  return { path: response.path, sent: response.sent }
}

const VIDEO_BITRATE = 3_500_000
const RECORDER_TIMESLICE_MS = 250
const VIDEO_MIME_CANDIDATES = [
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm;codecs=h264',
  'video/webm',
  'video/mp4;codecs=avc1.42E01E',
  'video/mp4;codecs=h264',
  'video/mp4',
] as const

export function selectSupportedVideoMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return undefined
  }
  return VIDEO_MIME_CANDIDATES.find((mime) => MediaRecorder.isTypeSupported(mime))
}

function createCanvasRecorder(stream: MediaStream, mimeType?: string): MediaRecorder {
  const attempts: MediaRecorderOptions[] = mimeType
    ? [{ mimeType, videoBitsPerSecond: VIDEO_BITRATE }, { mimeType }, { videoBitsPerSecond: VIDEO_BITRATE }, {}]
    : [{ videoBitsPerSecond: VIDEO_BITRATE }, {}]
  let lastError: unknown
  for (const options of attempts) {
    try {
      return Object.keys(options).length > 0 ? new MediaRecorder(stream, options) : new MediaRecorder(stream)
    } catch (error) {
      lastError = error
    }
  }
  throw lastError instanceof Error ? lastError : new Error('MediaRecorder is not supported on this device')
}

export async function exportCanvasMp4(
  canvas: HTMLCanvasElement,
  project: string,
  baseName: string,
  options: Partial<IVideoExportOptions> = {},
): Promise<IExportResult> {
  if (typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') {
    throw new Error('Video recording is not supported in this browser')
  }
  const fps = options.fps ?? 30
  const durationMs = Math.round((options.durationSec ?? 5) * 1000)
  const resolution: TVideoResolution = options.resolution ?? '720p'
  const stream = canvas.captureStream(fps)
  const chosenMime = selectSupportedVideoMime()
  let recordedBlob: Blob
  let actualMime = chosenMime ?? 'video/webm'

  try {
    const recorder = createCanvasRecorder(stream, chosenMime)
    const chunks: Blob[] = []
    recordedBlob = await new Promise<Blob>((resolve, reject) => {
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data)
      }
      recorder.onerror = () => reject(new Error('Failed to record canvas video'))
      recorder.onstop = () => {
        actualMime = recorder.mimeType || chosenMime || chunks[0]?.type || 'video/webm'
        const blob = new Blob(chunks, { type: actualMime })
        if (blob.size === 0) reject(new Error('Recorded video is empty'))
        else resolve(blob)
      }
      recorder.start(RECORDER_TIMESLICE_MS)
      window.setTimeout(() => {
        if (recorder.state !== 'inactive') recorder.stop()
      }, durationMs)
    })
  } finally {
    stream.getTracks().forEach((track) => track.stop())
  }

  const lowerMime = actualMime.toLowerCase()
  const uploadExt = lowerMime.includes('mp4') ? 'mp4' : lowerMime.includes('matroska') ? 'mkv' : 'webm'
  const form = new FormData()
  form.append('project', project)
  form.append('fileName', `${baseName}-${Date.now()}.mp4`)
  form.append('fps', String(fps))
  form.append('resolution', resolution)
  form.append('video', recordedBlob, `capture.${uploadExt}`)
  const response = await apiClient.post<{ ok: boolean; path: string; sent: boolean }>('/api/lab/export-mp4', form)
  return { path: response.path, sent: response.sent }
}
