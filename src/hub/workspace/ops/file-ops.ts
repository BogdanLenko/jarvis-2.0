import { cp, mkdir, rename, stat } from 'node:fs/promises'
import { basename, dirname, posix, sep } from 'node:path'
import { resolveSafePath, sanitizeFileName, sanitizeSlug } from '@/hub/workspace/safe-path'

async function pathExists(target: string): Promise<boolean> {
  try { await stat(target); return true } catch { return false }
}

function splitNameAndExt(name: string): { stem: string; ext: string } {
  const dot = name.lastIndexOf('.')
  if (dot <= 0) return { stem: name, ext: '' }
  return { stem: name.slice(0, dot), ext: name.slice(dot) }
}

export async function moveProjectPath(
  projectsDir: string,
  projectSlug: string,
  fromPath: string,
  toFolder = '',
  newName?: string,
): Promise<string> {
  const projectDir = await resolveSafePath(projectsDir, sanitizeSlug(projectSlug))
  const srcAbs = await resolveSafePath(projectDir, fromPath)
  const destName = newName?.trim() ? sanitizeFileName(newName) : basename(fromPath)
  const folder = toFolder.trim().replace(/^[/\\]+|[/\\]+$/g, '')
  const destRel = folder ? posix.join(folder, destName) : destName
  const destAbs = await resolveSafePath(projectDir, destRel)

  if (destAbs === srcAbs) return destRel
  if (destAbs.startsWith(`${srcAbs}${sep}`)) {
    throw new Error('Cannot move a folder into itself')
  }
  if (await pathExists(destAbs)) {
    throw new Error('Target already exists')
  }
  await mkdir(dirname(destAbs), { recursive: true, mode: 0o700 })
  await rename(srcAbs, destAbs)
  return destRel
}

export async function copyProjectPath(
  projectsDir: string,
  projectSlug: string,
  fromPath: string,
  toFolder = '',
): Promise<string> {
  const projectDir = await resolveSafePath(projectsDir, sanitizeSlug(projectSlug))
  const srcAbs = await resolveSafePath(projectDir, fromPath)
  const folder = toFolder.trim().replace(/^[/\\]+|[/\\]+$/g, '')
  const folderAbs = folder ? await resolveSafePath(projectDir, folder) : projectDir
  if (folderAbs === srcAbs || folderAbs.startsWith(`${srcAbs}${sep}`)) {
    throw new Error('Cannot copy a folder into itself')
  }

  const origName = basename(fromPath)
  const { stem, ext } = splitNameAndExt(origName)
  let candidateName = origName
  let destRel = folder ? posix.join(folder, candidateName) : candidateName
  let destAbs = await resolveSafePath(projectDir, destRel)
  let attempt = 1

  while (await pathExists(destAbs)) {
    candidateName = sanitizeFileName(attempt === 1 ? `${stem}-copy${ext}` : `${stem}-copy-${attempt}${ext}`)
    destRel = folder ? posix.join(folder, candidateName) : candidateName
    destAbs = await resolveSafePath(projectDir, destRel)
    attempt += 1
  }

  await mkdir(dirname(destAbs), { recursive: true, mode: 0o700 })
  await cp(srcAbs, destAbs, { recursive: true, force: false, errorOnExist: true })
  return destRel
}
