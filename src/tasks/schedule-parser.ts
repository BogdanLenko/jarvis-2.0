export type TTaskMode = 'reminder' | 'agent'

const AGENT_PREFIX = 'agent|'
const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000
const MINUTE_MS = 60_000
const WEEKDAY_MAP: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 }

interface ILocalParts { year: number; month: number; day: number; hour: number; minute: number; weekday: number }

function getLocalParts(date: Date, timeZone: string): ILocalParts {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hour12: false, weekday: 'short',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(date)
  const get = (type: string): string => parts.find((part) => part.type === type)?.value ?? '0'
  const hour = Number(get('hour'))
  return {
    year: Number(get('year')), month: Number(get('month')), day: Number(get('day')),
    hour: hour === 24 ? 0 : hour, minute: Number(get('minute')),
    weekday: WEEKDAY_MAP[get('weekday').toLowerCase().slice(0, 3)] ?? 0,
  }
}

function localTimeToUtc(year: number, month: number, day: number, hour: number, minute: number, timeZone: string): Date {
  const naiveUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0)
  const firstPass = getLocalParts(new Date(naiveUtc), timeZone)
  const firstAsUtc = Date.UTC(firstPass.year, firstPass.month - 1, firstPass.day, firstPass.hour, firstPass.minute, 0, 0)
  const candidate = naiveUtc - (firstAsUtc - naiveUtc)
  const secondPass = getLocalParts(new Date(candidate), timeZone)
  const secondAsUtc = Date.UTC(secondPass.year, secondPass.month - 1, secondPass.day, secondPass.hour, secondPass.minute, 0, 0)
  return new Date(candidate - (secondAsUtc - naiveUtc))
}

function parseClock(raw: string): { hour: number; minute: number } | null {
  const match = raw.match(/^([01]?\d|2[0-3]):([0-5]\d)$/)
  if (!match) return null
  return { hour: Number(match[1]), minute: Number(match[2]) }
}

function nextMatchingDay(after: Date, timeZone: string, hour: number, minute: number, allowedDays?: Set<number>): string {
  const nowParts = getLocalParts(after, timeZone)
  for (let offset = 0; offset <= 8; offset++) {
    const dayProbe = new Date(Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day + offset, 12, 0, 0))
    const probeYear = dayProbe.getUTCFullYear()
    const probeMonth = dayProbe.getUTCMonth() + 1
    const probeDay = dayProbe.getUTCDate()
    const probeWeekday = dayProbe.getUTCDay()
    if (allowedDays && !allowedDays.has(probeWeekday)) continue
    const utc = localTimeToUtc(probeYear, probeMonth, probeDay, hour, minute, timeZone)
    if (utc.getTime() > after.getTime()) return utc.toISOString()
  }
  return new Date(after.getTime() + DAY_MS).toISOString()
}

export function encodeRecurrence(mode: TTaskMode, rrule?: string): string | null {
  const rule = rrule?.trim()
  if (mode === 'agent') return `${AGENT_PREFIX}${rule || 'once'}`
  return rule || null
}

export function decodeRecurrence(encoded: string | null): { mode: TTaskMode; rrule: string | null } {
  if (!encoded) return { mode: 'reminder', rrule: null }
  if (encoded.startsWith(AGENT_PREFIX)) {
    const rule = encoded.slice(AGENT_PREFIX.length).trim()
    return { mode: 'agent', rrule: !rule || rule === 'once' ? null : rule }
  }
  return { mode: 'reminder', rrule: encoded }
}

export function computeNextRecurrence(rrule: string | null, timeZone: string, after: Date = new Date()): string | null {
  if (!rrule) return null
  const rule = rrule.trim().toLowerCase()
  if (rule === 'hourly') return new Date(after.getTime() + HOUR_MS).toISOString()
  const intervalMatch = rule.match(/^interval:(\d+)([mh])$/)
  if (intervalMatch) {
    const amount = Number(intervalMatch[1])
    if (amount > 0) return new Date(after.getTime() + amount * (intervalMatch[2] === 'h' ? HOUR_MS : MINUTE_MS)).toISOString()
  }
  if (rule.startsWith('daily@')) {
    const clock = parseClock(rule.slice(6))
    return clock ? nextMatchingDay(after, timeZone, clock.hour, clock.minute) : null
  }
  if (rule.startsWith('weekdays@')) {
    const clock = parseClock(rule.slice(9))
    return clock ? nextMatchingDay(after, timeZone, clock.hour, clock.minute, new Set([1, 2, 3, 4, 5])) : null
  }
  const weeklyMatch = rule.match(/^weekly@([a-z,]+)@(\d{1,2}:\d{2})$/)
  if (weeklyMatch) {
    const days = new Set((weeklyMatch[1] ?? '').split(',').map((name) => WEEKDAY_MAP[name.trim()]).filter((day): day is number => day !== undefined))
    const clock = parseClock(weeklyMatch[2] ?? '')
    return clock && days.size > 0 ? nextMatchingDay(after, timeZone, clock.hour, clock.minute, days) : null
  }
  return null
}

export function computeInitialNextRun(runAt: string | undefined, rrule: string | undefined, timeZone: string, now: Date = new Date()): string | null {
  const trimmed = runAt?.trim()
  if (trimmed) {
    const rel = trimmed.toLowerCase().match(/^in\s+(\d+)\s*([mhd])$/)
    if (rel) {
      const amount = Number(rel[1])
      const unit = rel[2] === 'd' ? DAY_MS : rel[2] === 'h' ? HOUR_MS : MINUTE_MS
      return new Date(now.getTime() + amount * unit).toISOString()
    }
    const clock = parseClock(trimmed)
    if (clock) return nextMatchingDay(now, timeZone, clock.hour, clock.minute)
    const parsed = Date.parse(trimmed)
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString()
  }
  return rrule ? computeNextRecurrence(rrule, timeZone, now) : null
}

export function formatTaskTime(iso: string | null, timeZone: string): string {
  if (!iso) return 'без срока'
  const date = new Date(iso)
  if (!Number.isFinite(date.getTime())) return iso
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(date)
}

export type TTaskAction =
  | { action: 'create'; title: string; mode: TTaskMode; runAt?: string; rrule?: string }
  | { action: 'complete' | 'cancel'; id: number }
  | { action: 'snooze'; id: number; minutes: number }

export function parseTaskActionJson(raw: string): TTaskAction | null {
  let parsed: unknown
  try { parsed = JSON.parse(raw) as unknown } catch { return null }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null
  const obj = parsed as Record<string, unknown>
  if (obj.action === 'create' && typeof obj.title === 'string' && obj.title.trim()) {
    const mode: TTaskMode = obj.mode === 'agent' ? 'agent' : 'reminder'
    return {
      action: 'create', title: obj.title.trim().slice(0, 240), mode,
      ...(typeof obj.runAt === 'string' ? { runAt: obj.runAt } : {}),
      ...(typeof obj.rrule === 'string' ? { rrule: obj.rrule } : {}),
    }
  }
  if ((obj.action === 'complete' || obj.action === 'cancel') && typeof obj.id === 'number' && Number.isSafeInteger(obj.id) && obj.id > 0) {
    return { action: obj.action, id: obj.id }
  }
  if (obj.action === 'snooze' && typeof obj.id === 'number' && Number.isSafeInteger(obj.id) && obj.id > 0) {
    const minutes = typeof obj.minutes === 'number' && obj.minutes > 0 ? Math.min(10_080, Math.round(obj.minutes)) : 60
    return { action: 'snooze', id: obj.id, minutes }
  }
  return null
}
