import { readFile, stat } from 'node:fs/promises'
import { extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { IOpenCodeAttachment } from '@/opencode/client/opencode-types'

const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024
const MAX_UTF8_SNIFF_BYTES = 2 * 1024 * 1024
const IMAGE_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp'])
const AUDIO_MIME_TYPES = new Set([
  'audio/ogg', 'audio/mpeg', 'audio/wav', 'audio/mp4', 'audio/x-m4a', 'audio/webm', 'audio/flac', 'audio/aac',
])
const TEXT_MIME_TYPES = new Set(['image/svg+xml', 'application/json'])
const CONVERT_TO_PNG_TYPES = new Set(['image/avif', 'image/bmp'])

const EXTENSION_TO_MIME: Record<string, string> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.pdf': 'application/pdf', '.svg': 'image/svg+xml', '.avif': 'image/avif', '.bmp': 'image/bmp',
  '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/x-m4a', '.flac': 'audio/flac', '.aac': 'audio/aac',
  '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.txt': 'text/plain', '.md': 'text/markdown', '.csv': 'text/csv', '.json': 'application/json', '.log': 'text/plain',
  '.py': 'text/x-python', '.ts': 'text/typescript', '.tsx': 'text/typescript', '.js': 'text/javascript', '.jsx': 'text/javascript',
  '.rs': 'text/x-rust', '.go': 'text/x-go', '.c': 'text/x-c', '.cpp': 'text/x-c++', '.h': 'text/x-c', '.java': 'text/x-java',
  '.sh': 'text/x-shellscript', '.sql': 'text/x-sql', '.yaml': 'text/yaml', '.yml': 'text/yaml', '.toml': 'text/plain',
  '.ini': 'text/plain', '.xml': 'text/xml', '.html': 'text/html', '.css': 'text/css', '.tex': 'text/x-tex', '.typ': 'text/plain',
}

function isValidUtf8Text(bytes: Uint8Array): boolean {
  if (bytes.byteLength > MAX_UTF8_SNIFF_BYTES || bytes.includes(0)) return false
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    return true
  } catch {
    return false
  }
}

function assertSupportedMime(mime: string): void {
  if (
    IMAGE_MIME_TYPES.has(mime)
    || AUDIO_MIME_TYPES.has(mime)
    || mime === 'application/pdf'
    || TEXT_MIME_TYPES.has(mime)
    || mime.startsWith('text/')
  ) {
    return
  }
  if (CONVERT_TO_PNG_TYPES.has(mime)) {
    throw new Error(`Unsupported image format ${mime}: convert to PNG first`)
  }
  throw new Error(`Unsupported attachment type: ${mime}`)
}

function validateDataUrl(uri: string): void {
  const commaIndex = uri.indexOf(',')
  if (commaIndex === -1) throw new Error('Malformed data: attachment URL')
  const meta = uri.slice('data:'.length, commaIndex)
  const payload = uri.slice(commaIndex + 1)
  const isBase64 = meta.endsWith(';base64')
  const mime = (isBase64 ? meta.slice(0, -';base64'.length) : meta.split(';')[0] ?? '').toLowerCase() || 'text/plain'
  assertSupportedMime(mime)
  const byteLength = isBase64
    ? Buffer.from(payload, 'base64').byteLength
    : Buffer.byteLength(decodeURIComponent(payload), 'utf8')
  if (byteLength > MAX_ATTACHMENT_BYTES) {
    throw new Error('Attachment exceeds 20 MiB limit')
  }
}

async function validateFileUrl(uri: string): Promise<void> {
  const path = fileURLToPath(uri)
  const info = await stat(path)
  if (!info.isFile()) throw new Error('File attachment must point to a regular file')
  if (info.size > MAX_ATTACHMENT_BYTES) throw new Error('Attachment exceeds 20 MiB limit')
  const knownMime = EXTENSION_TO_MIME[extname(path).toLowerCase()]
  if (knownMime) {
    assertSupportedMime(knownMime)
    return
  }
  if (info.size <= MAX_UTF8_SNIFF_BYTES) {
    const bytes = new Uint8Array(await readFile(path))
    if (isValidUtf8Text(bytes)) return
  }
  throw new Error('Unsupported attachment type: application/octet-stream')
}

export async function validateAttachments(attachments: ReadonlyArray<IOpenCodeAttachment>): Promise<IOpenCodeAttachment[]> {
  const validated: IOpenCodeAttachment[] = []
  for (const attachment of attachments) {
    const parsed = (() => {
      try { return new URL(attachment.uri) } catch { return null }
    })()
    if (!parsed || (parsed.protocol !== 'file:' && parsed.protocol !== 'data:')) {
      throw new Error('Attachment URI must use file: or data: scheme')
    }
    if (parsed.protocol === 'data:') validateDataUrl(attachment.uri)
    else await validateFileUrl(attachment.uri)
    validated.push(attachment.name ? { uri: attachment.uri, name: attachment.name } : { uri: attachment.uri })
  }
  return validated
}
