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

export async function exportCanvasMp4(
  canvas: HTMLCanvasElement,
  project: string,
  baseName: string,
  options: Partial<IVideoExportOptions> = {},
): Promise<IExportResult> {
  const fps = options.fps ?? 30
  const durationMs = Math.round((options.durationSec ?? 5) * 1000)
  const resolution: TVideoResolution = options.resolution ?? '720p'
  const stream = canvas.captureStream(fps)
  const preferredMime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm'
  const recorder = new MediaRecorder(stream, { mimeType: preferredMime, videoBitsPerSecond: 3_500_000 })
  const chunks: Blob[] = []

  const recordedBlob = await new Promise<Blob>((resolve, reject) => {
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data)
    }
    recorder.onerror = () => reject(new Error('Failed to record canvas video'))
    recorder.onstop = () => resolve(new Blob(chunks, { type: preferredMime }))
    recorder.start()
    window.setTimeout(() => {
      if (recorder.state !== 'inactive') recorder.stop()
    }, durationMs)
  })

  stream.getTracks().forEach((track) => track.stop())

  const form = new FormData()
  form.append('project', project)
  form.append('fileName', `${baseName}-${Date.now()}.mp4`)
  form.append('fps', String(fps))
  form.append('resolution', resolution)
  form.append('video', recordedBlob, 'capture.webm')
  const response = await apiClient.post<{ ok: boolean; path: string; sent: boolean }>('/api/lab/export-mp4', form)
  return { path: response.path, sent: response.sent }
}
