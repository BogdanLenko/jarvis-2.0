import { extname } from 'node:path'
import type { IVoiceConfig } from '@/config/config-types'

export type TSttFetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>

export interface IAudioFilePayload {
  fileName: string
  mimeType: string
  data: Uint8Array
}

const FORMAT_BY_EXT: Record<string, string> = {
  '.ogg': 'ogg', '.oga': 'ogg', '.opus': 'ogg', '.mp3': 'mp3',
  '.wav': 'wav', '.m4a': 'm4a', '.flac': 'flac', '.webm': 'webm', '.aac': 'aac',
}
const FORMAT_BY_MIME: Record<string, string> = {
  'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a', 'audio/flac': 'flac', 'audio/webm': 'webm', 'audio/aac': 'aac',
}
const DEDICATED_ASR_RE = /whisper|asr|transcribe|deepgram|speech/i
const CHAT_SYSTEM_PROMPT = 'Transcribe the audio verbatim in the original language. Output ONLY the transcribed text with punctuation, no commentary or quotes.'

class SttHttpError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}

function scrubSecret(message: string, secret?: string): string {
  return secret ? message.split(secret).join('[REDACTED]') : message
}

function isLoopbackUrl(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase()
    return host === '127.0.0.1' || host === 'localhost' || host === '::1'
  } catch { return false }
}

export function hasUsableSttConfig(voice?: IVoiceConfig): boolean {
  if (!voice) return false
  return Boolean(voice.sttApiKey?.trim()) || isLoopbackUrl(voice.sttBaseUrl)
}

function resolveAudioFormat(audio: IAudioFilePayload): string {
  return FORMAT_BY_EXT[extname(audio.fileName).toLowerCase()] ?? FORMAT_BY_MIME[audio.mimeType.toLowerCase()] ?? 'ogg'
}

function extractChatTranscript(parsed: unknown): string {
  const choices = (parsed as { choices?: Array<{ message?: { content?: unknown } }> })?.choices
  const content = choices?.[0]?.message?.content
  if (typeof content === 'string') return content.trim()
  if (Array.isArray(content)) {
    return content.map((part) => (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string' ? (part as { text: string }).text : '')).join('').trim()
  }
  return ''
}

function buildRequest(voice: IVoiceConfig, audio: IAudioFilePayload, mode: 'openrouter-json' | 'openrouter-chat' | 'multipart'): { url: string; headers: Record<string, string>; body: string | FormData } {
  const base = voice.sttBaseUrl.replace(/\/+$/, '')
  const headers: Record<string, string> = {}
  if (voice.sttApiKey) headers.Authorization = `Bearer ${voice.sttApiKey}`
  if (mode === 'openrouter-chat') {
    headers['Content-Type'] = 'application/json'
    const userPrompt = voice.sttLanguage ? `Transcribe this audio verbatim (language: ${voice.sttLanguage}).` : 'Transcribe this audio verbatim.'
    return {
      url: `${base}/chat/completions`,
      headers,
      body: JSON.stringify({
        model: voice.sttModel,
        temperature: 0,
        messages: [
          { role: 'system', content: CHAT_SYSTEM_PROMPT },
          { role: 'user', content: [{ type: 'text', text: userPrompt }, { type: 'input_audio', input_audio: { data: Buffer.from(audio.data).toString('base64'), format: resolveAudioFormat(audio) } }] },
        ],
      }),
    }
  }
  if (mode === 'openrouter-json') {
    headers['Content-Type'] = 'application/json'
    return {
      url: `${base}/audio/transcriptions`,
      headers,
      body: JSON.stringify({
        model: voice.sttModel,
        input_audio: { data: Buffer.from(audio.data).toString('base64'), format: resolveAudioFormat(audio) },
        ...(voice.sttLanguage ? { language: voice.sttLanguage } : {}),
      }),
    }
  }
  const form = new FormData()
  const copy = new Uint8Array(audio.data.byteLength)
  copy.set(audio.data)
  form.append('file', new Blob([copy], { type: audio.mimeType }), audio.fileName)
  form.append('model', voice.sttModel)
  form.append('response_format', 'json')
  if (voice.sttLanguage) form.append('language', voice.sttLanguage)
  return { url: `${base}/audio/transcriptions`, headers, body: form }
}

async function callSttEndpoint(voice: IVoiceConfig, audio: IAudioFilePayload, mode: 'openrouter-json' | 'openrouter-chat' | 'multipart', request: TSttFetch): Promise<string> {
  const { url, headers, body } = buildRequest(voice, audio, mode)
  let response: Response
  try {
    response = await request(url, { method: 'POST', headers, body })
  } catch (error: unknown) {
    throw new Error(scrubSecret(error instanceof Error ? error.message : 'STT network request failed', voice.sttApiKey))
  }
  if (!response.ok) {
    const errorBody = await response.text().catch(() => '')
    const detail = scrubSecret(`STT HTTP ${response.status}${errorBody ? `: ${errorBody.slice(0, 200)}` : ''}`, voice.sttApiKey)
    throw new SttHttpError(response.status, detail)
  }
  const contentType = response.headers.get('content-type') ?? ''
  let transcript = ''
  if (contentType.includes('application/json')) {
    const parsed: unknown = await response.json()
    transcript = mode === 'openrouter-chat'
      ? extractChatTranscript(parsed)
      : (typeof (parsed as { text?: unknown })?.text === 'string' ? (parsed as { text: string }).text.trim() : '')
  } else {
    transcript = (await response.text()).trim()
  }
  if (!transcript) throw new Error('STT returned an empty transcript')
  return transcript
}

export async function transcribeAudioFile(voice: IVoiceConfig, audio: IAudioFilePayload, request: TSttFetch = globalThis.fetch): Promise<string> {
  if (voice.sttProtocol === 'openrouter-json' || voice.sttProtocol === 'openrouter-chat' || voice.sttProtocol === 'multipart') {
    return callSttEndpoint(voice, audio, voice.sttProtocol, request)
  }
  if (!voice.sttBaseUrl.includes('openrouter.ai')) {
    return callSttEndpoint(voice, audio, 'multipart', request)
  }
  const primary: 'openrouter-json' | 'openrouter-chat' = DEDICATED_ASR_RE.test(voice.sttModel) ? 'openrouter-json' : 'openrouter-chat'
  const fallback: 'openrouter-json' | 'openrouter-chat' = primary === 'openrouter-json' ? 'openrouter-chat' : 'openrouter-json'
  try {
    return await callSttEndpoint(voice, audio, primary, request)
  } catch (error: unknown) {
    if (error instanceof SttHttpError && (error.status === 400 || error.status === 404)) {
      return callSttEndpoint(voice, audio, fallback, request)
    }
    throw error
  }
}
