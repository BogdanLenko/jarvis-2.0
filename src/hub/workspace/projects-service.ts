import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { extname, join, posix } from 'node:path'
import type { IHubFileNode, IHubProject, IModelLogicDoc, ISceneBundle, ISceneManifest, TFileScope } from '@/hub/hub-types'
import { ensureDir, resolveSafePath, sanitizeFileName, sanitizeSlug } from '@/hub/workspace/safe-path'
import { ensureSeededWorkspace } from '@/hub/workspace/seed-demo-project'
import { transpilePhysicsCode, verifySceneBundle } from '@/hub/workspace/verify'

interface IProjectMeta { name?: string; description?: string; accent?: string }

function countNodes(nodes: IHubFileNode[]): number {
  let total = 0
  for (const node of nodes) {
    if (node.kind === 'folder' && node.children) total += countNodes(node.children)
    else total += 1
  }
  return total
}

function rankNode(node: IHubFileNode): number {
  return node.kind === 'folder' ? 0 : node.kind === 'scene' ? 1 : node.kind === 'circuit' ? 2 : node.kind === 'plot' ? 3 : 4
}

function getExt(name: string): string { return extname(name).replace(/^\./, '').toLowerCase() }

export class ProjectsService {
  readonly hubDir: string
  readonly projectsDir: string

  constructor(private readonly workspacesDir: string) {
    this.hubDir = join(workspacesDir, 'hub')
    this.projectsDir = join(this.hubDir, 'projects')
  }

  async init(): Promise<void> { await ensureSeededWorkspace(this.hubDir) }

  async listProjects(): Promise<IHubProject[]> {
    await this.init()
    const entries = await readdir(this.projectsDir, { withFileTypes: true })
    const projects: IHubProject[] = []
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue
      const dir = join(this.projectsDir, entry.name)
      const info = await stat(dir)
      const meta = await readFile(join(dir, 'project.json'), 'utf8').then((raw) => JSON.parse(raw) as IProjectMeta).catch(() => ({} as IProjectMeta))
      const tree = await this.buildTree(dir, '', 'project', entry.name)
      projects.push({ slug: entry.name, name: meta.name || entry.name, description: meta.description || '', accent: meta.accent || 'slate', updatedAt: info.mtime.toISOString(), fileCount: countNodes(tree) })
    }
    return projects.sort((left, right) => left.name.localeCompare(right.name, 'ru'))
  }

  async createProject(name: string, description = '', accent = 'slate'): Promise<IHubProject> {
    await this.init()
    const slug = sanitizeSlug(name)
    const dir = await resolveSafePath(this.projectsDir, slug)
    await ensureDir(dir)
    await ensureDir(join(dir, 'output'))
    await writeFile(join(dir, 'project.json'), JSON.stringify({ name: name.trim(), description: description.trim(), accent }, null, 2))
    await writeFile(join(dir, 'notes.md'), `# ${name.trim()}\n\nЗаметки к проекту.\n`)
    return { slug, name: name.trim(), description: description.trim(), accent, updatedAt: (await stat(dir)).mtime.toISOString(), fileCount: 1 }
  }

  async getProjectTree(slug: string): Promise<IHubFileNode[]> {
    await this.init()
    return this.buildTree(await resolveSafePath(this.projectsDir, sanitizeSlug(slug)), '', 'project', slug)
  }

  private async buildTree(absDir: string, relPrefix: string, scope: TFileScope, project?: string): Promise<IHubFileNode[]> {
    const entries = await readdir(absDir, { withFileTypes: true })
    const nodes: IHubFileNode[] = []
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name === 'project.json' || entry.isSymbolicLink()) continue
      const absPath = join(absDir, entry.name)
      const relPath = relPrefix ? posix.join(relPrefix, entry.name) : entry.name
      const info = await stat(absPath)
      const base = { name: entry.name, path: relPath, updatedAt: info.mtime.toISOString(), scope, ...(project ? { project } : {}) }
      if (entry.isDirectory()) {
        if (entry.name.endsWith('.scene')) { nodes.push({ ...base, kind: 'scene', ext: 'scene', size: info.size }); continue }
        nodes.push({ ...base, kind: 'folder', ext: '', size: 0, children: await this.buildTree(absPath, relPath, scope, project) })
      } else if (entry.isFile()) {
        const ext = getExt(entry.name)
        nodes.push({ ...base, kind: ext === 'plot' ? 'plot' : ext === 'circuit' ? 'circuit' : 'file', ext, size: info.size })
      }
    }
    return nodes.sort((left, right) => (rankNode(left) - rankNode(right)) || left.name.localeCompare(right.name, 'ru'))
  }

  async listAllFiles(): Promise<IHubFileNode[]> {
    const projects = await this.listProjects(); const collected: IHubFileNode[] = []
    const flatten = (nodes: IHubFileNode[]): void => {
      for (const node of nodes) { if (node.kind === 'folder' && node.children) flatten(node.children); else collected.push(node) }
    }
    for (const proj of projects) flatten(await this.getProjectTree(proj.slug))
    return collected
  }

  async resolveScopedFile(scope: TFileScope, relPath: string, project?: string): Promise<string> {
    if (scope === 'project') {
      if (!project) throw new Error('Missing project slug')
      const projectDir = await resolveSafePath(this.projectsDir, sanitizeSlug(project))
      return resolveSafePath(projectDir, relPath)
    }
    return resolveSafePath(this.workspacesDir, relPath)
  }

  async readText(scope: TFileScope, relPath: string, project?: string): Promise<string> {
    return readFile(await this.resolveScopedFile(scope, relPath, project), 'utf8')
  }

  async writeText(scope: TFileScope, relPath: string, content: string, project?: string): Promise<void> {
    const absPath = await this.resolveScopedFile(scope, relPath, project)
    await mkdir(join(absPath, '..'), { recursive: true, mode: 0o700 })
    await writeFile(absPath, content, 'utf8')
  }

  async saveBinary(project: string, folder: string, fileName: string, bytes: Uint8Array): Promise<string> {
    const safeName = sanitizeFileName(fileName)
    const relPath = folder.trim() ? posix.join(folder.trim(), safeName) : safeName
    const absPath = await this.resolveScopedFile('project', relPath, project)
    await mkdir(join(absPath, '..'), { recursive: true, mode: 0o700 })
    await writeFile(absPath, bytes)
    return relPath
  }

  async removePath(scope: TFileScope, relPath: string, project?: string): Promise<void> {
    const trimmed = relPath.trim()
    if (!trimmed || trimmed === '.' || trimmed === '/') throw new Error('Cannot delete workspace root')
    const absPath = await this.resolveScopedFile(scope, trimmed, project)
    if (absPath === this.workspacesDir || absPath === this.hubDir || absPath === this.projectsDir) {
      throw new Error('Cannot delete workspace root')
    }
    await rm(absPath, { recursive: true, force: true })
  }
  async makeFolder(project: string, relPath: string): Promise<void> { await ensureDir(await this.resolveScopedFile('project', relPath, project)) }

  async readSceneBundle(project: string, relPath: string): Promise<ISceneBundle> {
    const sceneDir = await this.resolveScopedFile('project', relPath, project)
    const manifest = JSON.parse(await readFile(join(sceneDir, 'manifest.json'), 'utf8')) as ISceneManifest
    const physicsCode = await readFile(join(sceneDir, 'physics2d.ts'), 'utf8').catch(() => readFile(join(sceneDir, 'physics.ts'), 'utf8').catch(() => ''))
    const sceneCode = await readFile(join(sceneDir, 'scene.ts'), 'utf8').catch(() => '')
    const state = await readFile(join(sceneDir, 'state.json'), 'utf8').then((raw) => JSON.parse(raw) as Record<string, number | boolean | string>).catch(() => ({}))
    const logic = await readFile(join(sceneDir, 'logic.json'), 'utf8').then((raw) => JSON.parse(raw) as IModelLogicDoc).catch(() => undefined)
    const passport = await readFile(join(sceneDir, 'scene-passport.json'), 'utf8').then((raw) => JSON.parse(raw) as unknown).catch(() => undefined)
    if ((manifest.engine === 'custom' || manifest.engine === 'hybrid2d') && physicsCode) {
      return { manifest, physicsCode, sceneCode, state, ...transpilePhysicsCode(physicsCode), verification: await verifySceneBundle(sceneDir), ...(logic ? { logic } : {}), ...(passport !== undefined ? { passport } : {}) }
    }
    return { manifest, physicsCode, sceneCode, state, ...(logic ? { logic } : {}), ...(passport !== undefined ? { passport } : {}) }
  }
}
