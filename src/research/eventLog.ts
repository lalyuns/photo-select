export type EventType =
  | 'session'
  | 'resume'
  | 'screen'
  | 'assign'
  | 'assign_group'
  | 'assign_unsorted'
  | 'batch'
  | 'record'
  | 'burst'
  | 'burst_open'
  | 'bookmark'
  | 'overview_jump'
  | 'undo'
  | 'reassign'
  | 'help'
  | 'zoom'
  | 'categories'
  | 'key_conflict'
  | 'picker'
  | 'archive'
  | 'note'

export interface LogEvent {
  t: number
  type: EventType
  [key: string]: unknown
}

const STORAGE_KEY = 'photo-select:events'
const MAX_EVENTS = 20000

let events: LogEvent[] = load()
const listeners = new Set<() => void>()
let saveTimer: ReturnType<typeof setTimeout> | undefined

function load(): LogEvent[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? (JSON.parse(raw) as LogEvent[]) : []
  } catch {
    return []
  }
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(events))
  } catch {
  }
}

export function logEvent(type: EventType, data: Record<string, unknown> = {}) {
  events.push({ t: Date.now(), type, ...data })
  if (events.length > MAX_EVENTS) events = events.slice(-MAX_EVENTS)
  clearTimeout(saveTimer)
  saveTimer = setTimeout(save, 500)
  listeners.forEach((fn) => fn())
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => {
    clearTimeout(saveTimer)
    save()
  })
}

export function getEvents(): readonly LogEvent[] {
  return events
}

export function clearEvents() {
  events = []
  save()
  listeners.forEach((fn) => fn())
}

export function subscribeEvents(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
