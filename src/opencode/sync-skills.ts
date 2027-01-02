import { chmod, lstat, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

const SKILLS_SUBPATH = join('.opencode', 'skills')
const JARVIS_SKILL_PREFIX = 'jarvis-'
const SKILL_FILE_NAME = 'SKILL.md'
const DIR_MODE = 0o700
const FILE_MODE = 0o600

async function assertNotSymlink(targetPath: string): Promise<void> {
  try {
    const info = await lstat(targetPath)
    if (info.isSymbolicLink()) {
      throw new Error(`Refusing to touch symlink during skill sync: ${targetPath}`)
    }
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') return
    throw error
  }
}

export async function syncJarvisSkills(repoRoot: string, workspacesDir: string): Promise<string[]> {
  const sourceRoot = join(resolve(repoRoot), SKILLS_SUBPATH)
  let entries
  try {
    entries = await readdir(sourceRoot, { withFileTypes: true })
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') return []
    throw error
  }

  const targetRoots = [
    join(resolve(workspacesDir), '.opencode'),
    join(resolve(workspacesDir), '.agents'),
  ]
  for (const targetRoot of targetRoots) {
    await assertNotSymlink(targetRoot)
    await assertNotSymlink(join(targetRoot, 'skills'))
  }

  const synced: string[] = []
  for (const entry of entries) {
    if (!entry.name.startsWith(JARVIS_SKILL_PREFIX)) continue
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue
    const sourceDir = join(sourceRoot, entry.name)
    const sourceFile = join(sourceDir, SKILL_FILE_NAME)
    await assertNotSymlink(sourceDir)
    await assertNotSymlink(sourceFile)
    let content: string
    try {
      content = await readFile(sourceFile, 'utf8')
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') continue
      throw error
    }

    for (const targetRoot of targetRoots) {
      const destDir = join(targetRoot, 'skills', entry.name)
      const destFile = join(destDir, SKILL_FILE_NAME)
      await mkdir(destDir, { recursive: true, mode: DIR_MODE })
      await assertNotSymlink(destDir)
      await assertNotSymlink(destFile)
      await writeFile(destFile, content, { encoding: 'utf8', mode: FILE_MODE })
      await chmod(destFile, FILE_MODE)
    }
    synced.push(entry.name)
  }
  return synced.sort()
}
