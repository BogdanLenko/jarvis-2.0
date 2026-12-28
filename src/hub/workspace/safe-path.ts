import { lstat, mkdir, realpath } from 'node:fs/promises'
import { isAbsolute, normalize, relative, resolve, sep } from 'node:path'

export function isWithinRoot(root: string, candidate: string): boolean {
  const rel = relative(root, candidate)
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

export function sanitizeSlug(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9а-яё_-]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    throw new Error('Invalid project slug')
  }
  return cleaned
}

export function sanitizeFileName(raw: string): string {
  const cleaned = raw.trim().replace(/[\\/\0]+/g, '_').replace(/^\.+/, '').slice(0, 128)
  if (!cleaned) throw new Error('Invalid file name')
  return cleaned
}

export async function ensureDir(dirPath: string): Promise<string> {
  await mkdir(dirPath, { recursive: true, mode: 0o700 })
  return realpath(dirPath)
}

export async function resolveSafePath(rootDir: string, relativePath: string): Promise<string> {
  if (relativePath.includes('\0')) throw new Error('Invalid path')
  const normalized = normalize(relativePath).replace(/^[/\\]+/, '')
  if (normalized.startsWith('..') || isAbsolute(normalized)) {
    throw new Error('Path escapes workspace root')
  }
  const realRoot = await ensureDir(rootDir)
  const target = resolve(realRoot, normalized)
  if (target !== realRoot && !target.startsWith(`${realRoot}${sep}`)) {
    throw new Error('Path escapes workspace root')
  }
  let current = realRoot
  const segments = normalized ? normalized.split(sep).filter(Boolean) : []
  for (const segment of segments) {
    if (segment === '.' || segment === '..') throw new Error('Invalid path segment')
    current = resolve(current, segment)
    try {
      const stats = await lstat(current)
      if (stats.isSymbolicLink()) throw new Error('Symlinks are not permitted')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') break
      throw error
    }
  }
  return target
}

export function guessMimeType(filePath: string): string {
  const ext = filePath.toLowerCase().split('.').pop() ?? ''
  const map: Record<string, string> = {
    html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8',
    js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8',
    woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', ico: 'image/x-icon',
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
    svg: 'image/svg+xml', pdf: 'application/pdf', mp4: 'video/mp4', webm: 'video/webm',
    csv: 'text/csv; charset=utf-8', md: 'text/markdown; charset=utf-8', json: 'application/json; charset=utf-8',
    plot: 'application/json; charset=utf-8', circuit: 'application/json; charset=utf-8', txt: 'text/plain; charset=utf-8', py: 'text/plain; charset=utf-8',
    ts: 'text/plain; charset=utf-8',
  }
  return map[ext] ?? 'application/octet-stream'
}
