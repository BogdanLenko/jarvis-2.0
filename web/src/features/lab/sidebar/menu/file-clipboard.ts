import { apiClient } from '@/lib'
import type { IHubFileNode } from '@/store'

export const DRAG_PATH_MIME = 'application/x-jarvis-path'

export interface IFileClipboard {
  mode: 'copy' | 'cut'
  path: string
  name: string
}

export interface IContextMenuState {
  node: IHubFileNode
  x: number
  y: number
}

export function getParentFolder(relPath: string): string {
  const slash = relPath.lastIndexOf('/')
  return slash < 0 ? '' : relPath.slice(0, slash)
}

export function canDropInto(srcPath: string, targetFolder: string): boolean {
  if (!srcPath || srcPath === targetFolder) return false
  if (getParentFolder(srcPath) === targetFolder) return false
  if (targetFolder && targetFolder.startsWith(`${srcPath}/`)) return false
  return true
}

export async function runProjectFileAction(
  action: 'move' | 'copy' | 'rename' | 'delete',
  project: string,
  payload: { fromPath: string; toFolder?: string; newName?: string; scope?: 'project' | 'global' },
): Promise<string> {
  if (action === 'move') {
    const res = await apiClient.post<{ path: string }>('/api/files/move', { project, fromPath: payload.fromPath, toFolder: payload.toFolder ?? '' })
    return `Перемещено: ${res.path}`
  }
  if (action === 'copy') {
    const res = await apiClient.post<{ path: string }>('/api/files/copy', { project, fromPath: payload.fromPath, toFolder: payload.toFolder ?? '' })
    return `Скопировано: ${res.path}`
  }
  if (action === 'rename') {
    const toFolder = getParentFolder(payload.fromPath)
    await apiClient.post('/api/files/move', { project, fromPath: payload.fromPath, toFolder, newName: payload.newName })
    return `Переименовано: ${payload.newName ?? payload.fromPath}`
  }
  await apiClient.delete('/api/files', { scope: payload.scope ?? 'project', project, path: payload.fromPath })
  return `Удалено: ${payload.fromPath}`
}

export async function runProjectAction(action: 'rename' | 'delete', slug: string, newName?: string): Promise<string> {
  if (action === 'rename') {
    const trimmed = (newName ?? '').trim()
    await apiClient.patch('/api/projects', { slug, name: trimmed })
    return `Переименовано: ${trimmed}`
  }
  await apiClient.delete('/api/projects', { slug })
  return `Проект удалён`
}
