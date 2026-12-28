import { realpath } from 'node:fs/promises'
import { dirname, resolve, sep } from 'node:path'
import type { IConfig, IOpenCodeConfig, TEnvironment } from '@/config/config-types'

async function canonicalPath(path: string): Promise<string> {
  let current = resolve(path)
  const suffix: string[] = []
  while (true) {
    try {
      return resolve(await realpath(current), ...suffix.reverse())
    } catch (error: unknown) {
      if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error
      const parent = dirname(current)
      if (parent === current) throw error
      suffix.push(current.slice(parent.length + 1))
      current = parent
    }
  }
}

function overlaps(first: string, second: string): boolean {
  return first === second || first.startsWith(`${second}${sep}`) || second.startsWith(`${first}${sep}`)
}

export async function assertIsolatedStorage(
  config: Pick<IConfig, 'isClone' | 'databasePath' | 'workspacesDir'> & {
    opencode?: Pick<IOpenCodeConfig, 'configPath'>
  },
  environment: TEnvironment,
  root = process.cwd(),
  canonicalize: (path: string) => Promise<string> = canonicalPath,
): Promise<void> {
  if (!config.isClone) return
  const productionDatabase = resolve(root, environment.DATABASE_PATH || './data/jarvis.db')
  const productionWorkspaces = resolve(root, environment.WORKSPACES_DIR || './workspaces')
  const [cloneDb, cloneDir, productionDb, productionDir] = await Promise.all([
    canonicalize(config.databasePath), canonicalize(config.workspacesDir),
    canonicalize(productionDatabase), canonicalize(productionWorkspaces),
  ])
  if (cloneDb === productionDb) throw new Error('Clone database resolves to production database')
  if (overlaps(cloneDir, productionDir)) throw new Error('Clone workspace resolves inside production workspace')
  if (overlaps(cloneDb, productionDir) || overlaps(productionDb, cloneDir)) throw new Error('Clone and production storage paths overlap')
  const cloneConfigPath = config.opencode?.configPath
  if (!cloneConfigPath) return
  const resolvedCloneConfig = await canonicalize(cloneConfigPath)
  if (resolvedCloneConfig === productionDb || overlaps(resolvedCloneConfig, productionDir)) {
    throw new Error('Clone OpenCode config resolves inside production storage')
  }
  const prodConfigEnv = environment.OPENCODE_CONFIG_PATH?.trim()
  if (!prodConfigEnv) return
  const resolvedProdConfig = await canonicalize(resolve(root, prodConfigEnv))
  if (resolvedCloneConfig === resolvedProdConfig) {
    throw new Error('Clone OpenCode config resolves to production config')
  }
}
