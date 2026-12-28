import { lstat, mkdir, realpath } from 'node:fs/promises'
import { join, resolve } from 'node:path'

function validId(id: number): boolean {
  return Number.isSafeInteger(id) && id > 0
}

export async function ensureWorkspace(root: string, botId: number, chatId: number, threadId: number | null): Promise<string> {
  if (!validId(botId) || !validId(chatId) || (threadId !== null && !validId(threadId))) {
    throw new Error('Invalid workspace address')
  }
  const absoluteRoot = resolve(root)
  await mkdir(absoluteRoot, { recursive: true, mode: 0o700 })
  if ((await realpath(absoluteRoot)) !== absoluteRoot) throw new Error('Workspace root must not contain symbolic links')
  let current = absoluteRoot
  for (const part of [String(botId), String(chatId), threadId === null ? 'general' : String(threadId)]) {
    current = join(current, part)
    await mkdir(current, { mode: 0o700 }).catch((error: unknown) => {
      if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error
    })
    const stat = await lstat(current)
    if (!stat.isDirectory() || stat.isSymbolicLink() || (await realpath(current)) !== current) {
      throw new Error('Workspace path contains an unsafe directory')
    }
  }
  return current
}
