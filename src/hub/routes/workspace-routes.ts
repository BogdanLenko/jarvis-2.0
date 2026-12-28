import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { IHubDependencies, IHubPreferences, IHubTask, IStudyData } from '@/hub/hub-types'
import { buildDashboardAnalytics, handleBoardRoute, readBoardsStore } from '@/hub/routes/boards'
import { handleStudyRoute } from '@/hub/routes/study'
import { ProjectsService } from '@/hub/workspace'
import { computeInitialNextRun, decodeRecurrence, encodeRecurrence } from '@/tasks/schedule-parser'

const DEFAULT_PREFS: IHubPreferences = {
  theme: 'light', language: 'en', exportFps: 30, exportDurationSec: 6, defaultProject: 'blackburn-pendulum', memoryNotes: '',
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8' } })
}

async function readJson<T>(path: string, fallback: T): Promise<T> {
  try { return JSON.parse(await readFile(path, 'utf8')) as T } catch { return fallback }
}

async function readTasks(projects: ProjectsService, deps: IHubDependencies): Promise<IHubTask[]> {
  if (deps.taskStore) {
    return deps.taskStore.listAll().map((task) => {
      const decoded = decodeRecurrence(task.recurrenceRule)
      return {
        id: task.id, title: task.title, status: task.status, mode: decoded.mode, rrule: decoded.rrule,
        nextRunAt: task.nextRunAt, timezone: task.timezone,
        column: task.status === 'done' ? 'done' : task.nextRunAt ? 'active' : 'planned',
        createdAt: task.createdAt, updatedAt: task.updatedAt,
      }
    })
  }
  return readJson<IHubTask[]>(join(projects.hubDir, 'tasks.json'), [])
}

async function saveJsonTasks(projects: ProjectsService, tasks: IHubTask[]): Promise<void> {
  await writeFile(join(projects.hubDir, 'tasks.json'), JSON.stringify(tasks, null, 2), 'utf8')
}

export async function handleWorkspaceRoute(
  request: Request,
  url: URL,
  projects: ProjectsService,
  deps: IHubDependencies,
): Promise<Response | null> {
  const { pathname } = url
  const method = request.method
  const studyPath = join(projects.hubDir, 'study.json')
  const prefsPath = join(projects.hubDir, 'prefs.json')

  if (pathname.startsWith('/api/board')) {
    return handleBoardRoute(request, url, projects, deps)
  }
  if (pathname === '/api/dashboard/analytics' && method === 'GET') {
    const [tasks, study, boardsStore] = await Promise.all([
      readTasks(projects, deps),
      readJson<IStudyData>(studyPath, { cards: [], updatedAt: '' }),
      readBoardsStore(projects),
    ])
    return json(await buildDashboardAnalytics(projects, tasks, study, boardsStore.boards))
  }
  if (pathname === '/api/tasks' && method === 'GET') return json({ tasks: await readTasks(projects, deps) })
  if (pathname === '/api/tasks' && method === 'POST') {
    const body = (await request.json()) as { title?: string; mode?: 'reminder' | 'agent'; runAt?: string; rrule?: string; column?: 'planned' | 'active' | 'done' }
    if (!body.title?.trim()) return json({ error: 'Task title is required' }, 400)
    const mode = body.mode === 'agent' ? 'agent' : 'reminder'
    const nextRunAt = computeInitialNextRun(body.runAt, body.rrule, deps.config.timezone)
    if (deps.taskStore && deps.defaultThreadId) {
      deps.taskStore.create({ threadId: await deps.defaultThreadId(), title: body.title.trim(), timezone: deps.config.timezone, dueAtUtc: nextRunAt, recurrenceRule: encodeRecurrence(mode, body.rrule), nextRunAt })
      return json({ tasks: await readTasks(projects, deps) }, 201)
    }
    const list = await readTasks(projects, deps)
    const now = new Date().toISOString()
    list.unshift({ id: Date.now(), title: body.title.trim(), status: body.column === 'done' ? 'done' : 'open', mode, rrule: body.rrule?.trim() || null, nextRunAt, timezone: deps.config.timezone, column: body.column ?? (nextRunAt ? 'active' : 'planned'), createdAt: now, updatedAt: now })
    await saveJsonTasks(projects, list)
    return json({ tasks: list }, 201)
  }
  if (pathname === '/api/tasks' && method === 'PATCH') {
    const body = (await request.json()) as { id?: number; status?: 'open' | 'done' | 'cancelled'; snoozeMinutes?: number; column?: 'planned' | 'active' | 'done' }
    if (typeof body.id !== 'number') return json({ error: 'Missing task id' }, 400)
    if (deps.taskStore) {
      if (body.snoozeMinutes) deps.taskStore.updateSchedule(body.id, new Date(Date.now() + body.snoozeMinutes * 60_000).toISOString())
      if (body.status) deps.taskStore.setStatus(body.id, body.status)
      return json({ tasks: await readTasks(projects, deps) })
    }
    const list = (await readTasks(projects, deps)).map((task) => task.id !== body.id ? task : {
      ...task, ...(body.status ? { status: body.status } : {}),
      ...(body.column ? { column: body.column, status: body.column === 'done' ? 'done' as const : 'open' as const } : {}),
      ...(body.snoozeMinutes ? { nextRunAt: new Date(Date.now() + body.snoozeMinutes * 60_000).toISOString() } : {}),
      updatedAt: new Date().toISOString(),
    })
    await saveJsonTasks(projects, list)
    return json({ tasks: list })
  }
  if (pathname === '/api/tasks' && method === 'DELETE') {
    const body = (await request.json()) as { id?: number }
    if (typeof body.id !== 'number') return json({ error: 'Missing task id' }, 400)
    if (deps.taskStore) deps.taskStore.setStatus(body.id, 'cancelled')
    else await saveJsonTasks(projects, (await readTasks(projects, deps)).filter((task) => task.id !== body.id))
    return json({ tasks: await readTasks(projects, deps) })
  }
  if (pathname.startsWith('/api/study')) {
    return handleStudyRoute(request, url, projects)
  }
  if (pathname === '/api/prefs' && method === 'GET') {
    const prefs = await readJson<IHubPreferences>(prefsPath, DEFAULT_PREFS)
    const [projectList, skills, tasks, study] = await Promise.all([
      projects.listProjects(), readdir(deps.config.skillsDir).catch(() => [] as string[]),
      readTasks(projects, deps), readJson<IStudyData>(studyPath, { cards: [], updatedAt: '' }),
    ])
    return json({
      prefs,
      stats: {
        projects: projectList.length, openTasks: tasks.filter((task) => task.status === 'open').length, cards: study.cards.length,
        telegramConnected: Boolean(deps.telegramApi && deps.config.chatId), databaseMode: deps.taskStore ? 'sqlite' : 'json', timezone: deps.config.timezone,
        authMode: deps.config.adminUser && deps.config.adminPassword ? (deps.config.botToken ? 'web+telegram' : 'web-login') : deps.config.devLocalOnly ? 'dev-local' : 'telegram-initdata',
      },
      skills: skills.filter((name) => !name.startsWith('.')),
      providers: deps.providerService ? 'connected' : 'standalone',
    })
  }
  if (pathname === '/api/prefs' && method === 'PUT') {
    const next: IHubPreferences = { ...(await readJson<IHubPreferences>(prefsPath, DEFAULT_PREFS)), ...((await request.json()) as Partial<IHubPreferences>) }
    await writeFile(prefsPath, JSON.stringify(next, null, 2), 'utf8')
    return json({ prefs: next })
  }

  return null
}
