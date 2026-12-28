import { basename, extname } from 'node:path'
import type { IMessage } from '@/telegram/auth/update-types'

const MAX_FILENAME_CHARS = 120
const MAX_UTF8_SNIFF_BYTES = 2 * 1024 * 1024
const BYTES_PER_KB = 1024

const OPENCODE_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp'])
const OPENCODE_TEXT_MIMES = new Set(['image/svg+xml', 'application/json'])

export type TIncomingMediaKind = 'image' | 'pdf' | 'audio' | 'text' | 'other'
export type TMediaSource = 'photo' | 'document' | 'audio' | 'video' | 'voice' | 'animation'

const PERSIST_VOICE_RE = /\b(save|keep|store|download|convert|trim|cut|ffmpeg)\b|сохран|запиш|остав|на\s+диск|в\s+файл|обреж|выреж|конверт|обработ/i

export function shouldPersistVoice(caption?: string): boolean {
  return Boolean(caption && PERSIST_VOICE_RE.test(caption))
}

export const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.pdf': 'application/pdf', '.svg': 'image/svg+xml', '.json': 'application/json',
  '.ogg': 'audio/ogg', '.oga': 'audio/ogg', '.opus': 'audio/ogg', '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav', '.m4a': 'audio/x-m4a', '.flac': 'audio/flac', '.aac': 'audio/aac', '.webm': 'audio/webm',
  '.mp4': 'video/mp4', '.txt': 'text/plain', '.md': 'text/markdown', '.csv': 'text/csv', '.log': 'text/plain',
  '.py': 'text/x-python', '.ts': 'text/typescript', '.tsx': 'text/typescript', '.js': 'text/javascript', '.jsx': 'text/javascript',
  '.rs': 'text/x-rust', '.go': 'text/x-go', '.c': 'text/x-c', '.cpp': 'text/x-c++', '.h': 'text/x-c', '.java': 'text/x-java',
  '.sh': 'text/x-shellscript', '.sql': 'text/x-sql', '.yaml': 'text/yaml', '.yml': 'text/yaml', '.toml': 'text/plain',
  '.ini': 'text/plain', '.xml': 'text/xml', '.html': 'text/html', '.css': 'text/css', '.tex': 'text/x-tex', '.typ': 'text/plain',
}

export interface IMediaDescriptor {
  source: TMediaSource
  fileId: string
  fallbackName: string
  mimeType: string
  fileSize?: number
}

export function hasMessageMedia(message: IMessage): boolean {
  return Boolean(
    (message.photo && message.photo.length > 0)
    || message.document || message.audio || message.video || message.voice || message.animation,
  )
}

export function extractDescriptors(message: IMessage): IMediaDescriptor[] {
  const items: IMediaDescriptor[] = []
  if (message.photo && message.photo.length > 0) {
    const largest = message.photo[message.photo.length - 1]
    if (largest) items.push({ source: 'photo', fileId: largest.file_id, fallbackName: 'photo.jpg', mimeType: 'image/jpeg', fileSize: largest.file_size })
  }
  const slots: Array<[TMediaSource, typeof message.document, string, string]> = [
    ['document', message.document, 'document.bin', 'application/octet-stream'],
    ['audio', message.audio, 'audio.mp3', 'audio/mpeg'],
    ['video', message.video, 'video.mp4', 'video/mp4'],
    ['voice', message.voice, 'voice.ogg', 'audio/ogg'],
    ['animation', message.animation, 'animation.mp4', 'video/mp4'],
  ]
  for (const [source, entry, fallbackName, defaultMime] of slots) {
    if (!entry) continue
    items.push({ source, fileId: entry.file_id, fallbackName: entry.file_name || fallbackName, mimeType: entry.mime_type || defaultMime, fileSize: entry.file_size })
  }
  return items
}

export function isValidUtf8Text(bytes: Uint8Array): boolean {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_UTF8_SNIFF_BYTES || bytes.includes(0)) return false
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    return true
  } catch {
    return false
  }
}

export function classifyIncomingMedia(
  mime: string,
  fileName: string,
  bytes: Uint8Array,
): { kind: TIncomingMediaKind; resolvedMime: string } {
  const extMime = MIME_BY_EXT[extname(fileName).toLowerCase()]
  const resolved = (mime !== 'application/octet-stream' && mime) ? mime.toLowerCase() : (extMime ?? 'application/octet-stream')
  if (OPENCODE_IMAGE_MIMES.has(resolved)) return { kind: 'image', resolvedMime: resolved }
  if (resolved === 'application/pdf') return { kind: 'pdf', resolvedMime: resolved }
  if (resolved.startsWith('audio/')) return { kind: 'audio', resolvedMime: resolved }
  if (OPENCODE_TEXT_MIMES.has(resolved) || resolved.startsWith('text/')) return { kind: 'text', resolvedMime: resolved }
  if (resolved === 'application/octet-stream' && isValidUtf8Text(bytes)) {
    return { kind: 'text', resolvedMime: 'text/plain' }
  }
  return { kind: 'other', resolvedMime: resolved }
}

export function sanitizeFileName(rawName: string, remotePath: string): string {
  const base = basename(rawName.replace(/\\/g, '/'))
  const cleaned = base.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '_').replace(/^\.+/, '').trim()
  const remoteExt = extname(remotePath).toLowerCase()
  let candidate = cleaned || 'file'
  if (!extname(candidate) && remoteExt) candidate = `${candidate}${remoteExt}`
  if (candidate.length > MAX_FILENAME_CHARS) {
    const ext = extname(candidate)
    candidate = `${candidate.slice(0, Math.max(1, MAX_FILENAME_CHARS - ext.length))}${ext}`
  }
  return candidate
}

export function formatFileSize(bytes: number): string {
  return bytes < BYTES_PER_KB ? `${bytes} B` : `${(bytes / BYTES_PER_KB).toFixed(1)} KB`
}
