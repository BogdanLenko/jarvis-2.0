import { extname } from 'node:path'
import type { IVoiceConfig } from '@/config/config-types'

export type TSttFetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>

export interface IAudioFilePayload {
  fileName: string
  mimeType: string
  data: Uint8Array
}

const FORMAT_BY_EXT: Record<string, string> = {
  '.ogg': 'ogg',
  '.oga': 'ogg',
  '.opus': 'ogg',
  '.mp3': 'mp3',
  '.wav': 'wav',
  '.m4a': 'm4a',
  '.flac': 'flac',
  '.webm': 'webm',
  '.aac': 'aac',
}

const FORMAT_BY_MIME: Record<string, string> = {
  'audio/ogg': 'ogg',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/flac': 'flac',
  'audio/webm': 'webm',
  'audio/aac': 'aac',
}

function scrubSecret(message: string, secret?: string): string {
  return secret ? message.split(secret).join('[REDACTED]') : message
}

function isLoopbackUrl(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase()
    return host === '127.0.0.1' || host === 'localhost' || host === '::1'
  } catch {
    return false
  }
}

export function hasUsableSttConfig(voice?: IVoiceConfig): boolean {
  if (!voice) return false
  return Boolean(voice.sttApiKey?.trim()) || isLoopbackUrl(voice.sttBaseUrl)
}

function resolveAudioFormat(audio: IAudioFilePayload): string {
  return FORMAT_BY_EXT[extname(audio.fileName).toLowerCase()]
    ?? FORMAT_BY_MIME[audio.mimeType.toLowerCase()]
    ?? 'ogg'
}

export async function transcribeAudioFile(
  voice: IVoiceConfig,
  audio: IAudioFilePayload,
  request: TSttFetch = globalThis.fetch,
): Promise<string> {
  const endpoint = `${voice.sttBaseUrl.replace(/\/+$/, '')}/audio/transcriptions`
  const useOpenRouterJson = voice.sttProtocol === 'openrouter-json'
    || (voice.sttProtocol === 'auto' && voice.sttBaseUrl.includes('openrouter.ai'))
  const headers: Record<string, string> = {}
  if (voice.sttApiKey) headers.Authorization = `Bearer ${voice.sttApiKey}`

  let body: string | FormData
  if (useOpenRouterJson) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify({
      model: voice.sttModel,
      input_audio: {
        data: Buffer.from(audio.data).toString('base64'),
        format: resolveAudioFormat(audio),
      },
    })
  } else {
    const form = new FormData()
    const copy = new Uint8Array(audio.data.byteLength)
    copy.set(audio.data)
    form.append('file', new Blob([copy], { type: audio.mimeType }), audio.fileName)
    form.append('model', voice.sttModel)
    form.append('response_format', 'json')
    if (voice.sttLanguage) form.append('language', voice.sttLanguage)
    body = form
  }

  let response: Response
  try {
    response = await request(endpoint, { method: 'POST', headers, body })
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : 'STT network request failed'
    throw new Error(scrubSecret(detail, voice.sttApiKey))
  }
  if (!response.ok) {
    const errorBody = await response.text().catch(() => '')
    const detail = scrubSecret(`STT HTTP ${response.status}${errorBody ? `: ${errorBody.slice(0, 200)}` : ''}`, voice.sttApiKey)
    throw new Error(detail)
  }
  const contentType = response.headers.get('content-type') ?? ''
  let transcript = ''
  if (contentType.includes('application/json')) {
    const parsed = await response.json() as { text?: unknown }
    transcript = typeof parsed.text === 'string' ? parsed.text.trim() : ''
  } else {
    transcript = (await response.text()).trim()
  }
  if (!transcript) throw new Error('STT returned an empty transcript')
  return transcript
}
