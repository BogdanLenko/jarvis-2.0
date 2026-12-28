import { existsSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { IBoardDocument, IHubTask, IStudyData } from '@/hub/hub-types'
import { UI_COMMAND_FILE, UI_CONTEXT_FILE, type IHubUiContext } from '@/hub/sync/hub-event-bus'
import type { ITaskStore } from '@/storage/tasks'

function resolveAppScript(localRel: string, srcRel: string): string {
  const candidates = [
    resolve(import.meta.dir, localRel),
    resolve(import.meta.dir, '..', srcRel),
    resolve(process.cwd(), srcRel),
  ]
  return candidates.find((candidate) => existsSync(candidate)) ?? candidates[0]!
}

const VERIFY_WORKER_PATH = resolveAppScript('../workspace/verify/verify-worker.ts', 'src/hub/workspace/verify/verify-worker.ts')
const VERIFY_URLS_PATH = resolveAppScript('../../tools/verify-urls.ts', 'src/tools/verify-urls.ts')
const RENDER_CIRCUIT_PATH = resolveAppScript('../../tools/render-circuit-svg.ts', 'src/tools/render-circuit-svg.ts')
const BUILD_PPTX_PATH = resolveAppScript('../../tools/pptx/build-pptx.ts', 'src/tools/pptx/build-pptx.ts')

const MAX_PROJECTS = 10
const MAX_FILES_PER_PROJECT = 8
const MAX_SNAPSHOT_CHARS = 2400

async function readJsonSafe<T>(path: string): Promise<T | null> {
  try { return JSON.parse(await readFile(path, 'utf8')) as T } catch { return null }
}

async function listProjectLines(projectsDir: string): Promise<string[]> {
  let entries
  try { entries = await readdir(projectsDir, { withFileTypes: true }) } catch { return [] }
  const lines: string[] = []
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.') || lines.length >= MAX_PROJECTS) continue
    const dir = join(projectsDir, entry.name)
    const meta = await readJsonSafe<{ name?: string }>(join(dir, 'project.json'))
    const children = await readdir(dir, { withFileTypes: true }).catch(() => [])
    const items = children
      .filter((child) => !child.name.startsWith('.') && child.name !== 'project.json')
      .map((child) => (child.name.endsWith('.scene') || child.name.endsWith('.plot') || child.name.endsWith('.circuit') ? child.name : child.isDirectory() ? `${child.name}/` : child.name))
      .slice(0, MAX_FILES_PER_PROJECT)
    lines.push(`- \`${entry.name}\` (${meta?.name || entry.name}): ${items.length > 0 ? items.join(', ') : 'empty'}`)
  }
  return lines
}

async function listBoardLines(hubDir: string): Promise<string[]> {
  const multi = await readJsonSafe<{ boards?: IBoardDocument[] }>(join(hubDir, 'boards.json'))
  if (multi?.boards && multi.boards.length > 0) {
    return multi.boards.slice(0, 8).map((board) => `- \`${board.id}\` "${board.name}" (${board.nodes?.length ?? 0} nodes)`)
  }
  const legacy = await readJsonSafe<{ nodes?: unknown[] }>(join(hubDir, 'board.json'))
  return legacy ? [`- \`main\` (${legacy.nodes?.length ?? 0} nodes)`] : []
}

async function listStudyLines(hubDir: string): Promise<string[]> {
  const study = await readJsonSafe<IStudyData>(join(hubDir, 'study.json'))
  if (!study) return []
  const cards = study.cards ?? []
  const quizzes = study.quizzes ?? []
  const deckNames = study.decks && study.decks.length > 0
    ? study.decks.map((deck) => deck.name)
    : Array.from(new Set(cards.map((card) => card.deck)))
  return deckNames.slice(0, 10).map((name) => {
    const cCount = cards.filter((card) => card.deck === name).length
    const qCount = quizzes.filter((quiz) => quiz.deck === name).length
    return `- "${name}": ${cCount} cards, ${qCount} quizzes`
  })
}

async function listOpenTaskLines(hubDir: string, taskStore?: ITaskStore): Promise<string[]> {
  if (taskStore) {
    const open = taskStore.listOpen().slice(0, 5)
    return open.map((task) => `- #${task.id} ${task.title}${task.recurrenceRule ? ` (${task.recurrenceRule})` : ''}`)
  }
  const raw = await readJsonSafe<{ tasks?: IHubTask[] }>(join(hubDir, 'tasks.json'))
  const open = (raw?.tasks ?? []).filter((task) => task.status === 'open').slice(0, 5)
  return open.map((task) => `- #${task.id} [${task.mode}] ${task.title}${task.rrule ? ` (${task.rrule})` : ''}`)
}

export async function buildHubContextSnapshot(options: {
  workspacesDir: string
  taskStore?: ITaskStore
  uiContext?: IHubUiContext | null
}): Promise<string | null> {
  const hubDir = join(options.workspacesDir, 'hub')
  const ui = options.uiContext ?? await readJsonSafe<IHubUiContext>(join(hubDir, UI_CONTEXT_FILE))
  const [projects, boards, decks, tasks] = await Promise.all([
    listProjectLines(join(hubDir, 'projects')),
    listBoardLines(hubDir),
    listStudyLines(hubDir),
    listOpenTaskLines(hubDir, options.taskStore),
  ])

  const sections: string[] = [
    '## LIVE SCIENTIFIC WORKSPACE HUB CONTEXT',
    `Hub root: \`${hubDir}\``,
  ]
  if (ui) {
    const parts = [`tab=\`${ui.activeTab}\``]
    if (ui.activeProject) parts.push(`project=\`${ui.activeProject}\``)
    if (ui.activeFilePath) parts.push(`file=\`${ui.activeFilePath}\` (${ui.activeFileKind ?? 'file'})`)
    if (ui.activeBoardId) parts.push(`board=\`${ui.activeBoardId}\``)
    if (ui.activeStudyDeck) parts.push(`deck="${ui.activeStudyDeck}"`)
    sections.push(`User screen now: ${parts.join(', ')}`)
    if (ui.runtimeError) {
      sections.push(`⚠️ BROWSER RUNTIME ERROR on active scene: ${ui.runtimeError} — DO NOT claim the simulation works until this error is fixed!`)
    }
  }
  if (projects.length > 0) sections.push(`Projects:\n${projects.join('\n')}`)
  if (boards.length > 0) sections.push(`Boards (\`boards.json\`):\n${boards.join('\n')}`)
  if (decks.length > 0) sections.push(`Study decks (\`study.json\`):\n${decks.join('\n')}`)
  if (tasks.length > 0) sections.push(`Open tasks:\n${tasks.join('\n')}`)
  sections.push(
    `CLIs: scene verify \`bun run ${VERIFY_WORKER_PATH} <absSceneDir>\` | URL verify \`bun run ${VERIFY_URLS_PATH} <url|--file>\` | circuit SVG \`bun run ${RENDER_CIRCUIT_PATH} <in.circuit> <out.svg>\` | PPTX \`bun run ${BUILD_PPTX_PATH} <deck.json> <out.pptx>\``,
    `Live sync: editing files under \`${hubDir}/\` (projects, \`*.scene/\`, \`*.plot\`, \`*.circuit\`, \`boards.json\`, \`study.json\`, \`tasks.json\`) auto-refreshes the open Hub UI in real time.`,
    `UI control: write one-shot JSON to \`${join(hubDir, UI_COMMAND_FILE)}\` to open an item or notify user, e.g. \`{"action":"open-file","project":"<slug>","path":"<name>.scene","message":"Opened"}\` (actions: \`open-file\`, \`open-board\`, \`open-deck\`, \`switch-tab\`, \`toast\`).`,
  )

  const combined = sections.join('\n')
  return combined.length > MAX_SNAPSHOT_CHARS ? `${combined.slice(0, MAX_SNAPSHOT_CHARS - 1)}…` : combined
}
