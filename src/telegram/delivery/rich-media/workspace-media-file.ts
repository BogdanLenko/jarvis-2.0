import { realpath, stat } from 'node:fs/promises'
import { basename, extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export const MAX_TELEGRAM_PHOTO_BYTES = 10 * 1024 * 1024
export const MAX_TELEGRAM_DOCUMENT_BYTES = 50 * 1024 * 1024
export const MAX_RICH_MEDIA_ITEMS = 50

export const PHOTO_MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
}

const DOC_MIME_BY_EXT: Record<string, string> = {
  ...PHOTO_MIME_BY_EXT,
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.csv': 'text/csv',
  '.json': 'application/json',
  '.zip': 'application/zip',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
}

export interface IResolvedWorkspaceFile {
  absolutePath: string
  fileName: string
  size: number
  ext: string
  photoMime?: string
  docMime: string
}

export async function resolveSafeWorkspaceFile(
  rawTarget: string,
  realWorkspace: string,
): Promise<IResolvedWorkspaceFile | null> {
  let candidate: string
  try {
    candidate = rawTarget.toLowerCase().startsWith('file://')
      ? fileURLToPath(rawTarget)
      : resolve(realWorkspace, rawTarget)
  } catch {
    return null
  }
  try {
    const resolved = await realpath(candidate)
    if (resolved !== realWorkspace && !resolved.startsWith(`${realWorkspace}${sep}`)) return null
    const info = await stat(resolved)
    if (!info.isFile() || info.size > MAX_TELEGRAM_DOCUMENT_BYTES) return null
    const fileName = basename(resolved)
    const ext = extname(fileName).toLowerCase()
    return {
      absolutePath: resolved,
      fileName,
      size: info.size,
      ext,
      photoMime: PHOTO_MIME_BY_EXT[ext],
      docMime: DOC_MIME_BY_EXT[ext] ?? 'application/octet-stream',
    }
  } catch {
    return null
  }
}
