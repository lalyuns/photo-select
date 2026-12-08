import type { LogEvent } from './eventLog'

export interface SessionSummary {
  index: number
  startedAt: string
  source: string
  photoCount: number
  unsupported: Record<string, number>
  setupSeconds: number | null
  setupKeyConflicts: number
  customCategoryCount: number
  resumed: number
  sortSeconds: number | null
  assigned: number
  secondsPerPhoto: number | null
  undo: number
  reassign: number
  zoom: number
  helpOpens: number
  helpOpensFirstHalf: number
  helpOpensSecondHalf: number
  categoryUses: Record<string, number>
  keepUsesWithCustom: number
  pickers: { purpose: string; result: string }[]
  archive: { copied: number; moved: number; failed: number; simulated: boolean; stopped: boolean } | null
  groupAssigns: number
  groupPhotos: number
  batchesDone: number
  bulkUnsorted: number
  notes: Record<string, number>
}

const seconds = (ms: number) => Math.round(ms / 100) / 10

const MAX_GAP = 60_000

interface Working {
  summary: SessionSummary
  setupEnteredAt: number | null
  assignTimes: number[]
  helpTimes: number[]
}

function emptySession(index: number, e: LogEvent): SessionSummary {
  return {
    index,
    startedAt: new Date(e.t).toISOString(),
    source: String(e.source),
    photoCount: Number(e.photoCount),
    unsupported: (e.unsupported as Record<string, number>) ?? {},
    setupSeconds: null,
    setupKeyConflicts: 0,
    customCategoryCount: 0,
    resumed: 0,
    sortSeconds: null,
    assigned: 0,
    secondsPerPhoto: null,
    undo: 0,
    reassign: 0,
    zoom: 0,
    helpOpens: 0,
    helpOpensFirstHalf: 0,
    helpOpensSecondHalf: 0,
    categoryUses: {},
    keepUsesWithCustom: 0,
    pickers: [],
    archive: null,
    notes: {},
    groupAssigns: 0,
    groupPhotos: 0,
    batchesDone: 0,
    bulkUnsorted: 0,
  }
}

function finish({ summary, assignTimes, helpTimes }: Working): SessionSummary {
  if (assignTimes.length > 1) {
    let active = 0
    for (let i = 1; i < assignTimes.length; i++) active += Math.min(assignTimes[i] - assignTimes[i - 1], MAX_GAP)
    summary.sortSeconds = seconds(active)
    summary.secondsPerPhoto = seconds(active / (assignTimes.length - 1))
    const mid = assignTimes[Math.floor(assignTimes.length / 2)]
    summary.helpOpensFirstHalf = helpTimes.filter((t) => t < mid).length
    summary.helpOpensSecondHalf = helpTimes.filter((t) => t >= mid).length
  } else if (assignTimes.length === 1) {
    summary.sortSeconds = 0
  }
  return summary
}

function summarize(events: readonly LogEvent[]): SessionSummary[] {
  const sessions: Working[] = []
  let current: Working | null = null
  let pendingPickers: { purpose: string; result: string }[] = []

  for (const e of events) {
    if (e.type === 'session') {
      current = { summary: emptySession(sessions.length + 1, e), setupEnteredAt: null, assignTimes: [], helpTimes: [] }
      current.summary.pickers = pendingPickers
      pendingPickers = []
      sessions.push(current)
      continue
    }
    if (e.type === 'resume' && current && sessions.length > 1) {
      const previous = sessions[sessions.length - 2]
      previous.summary.pickers.push(...current.summary.pickers)
      previous.summary.resumed++
      sessions.pop()
      current = previous
      continue
    }
    if (e.type === 'picker') {
      const entry = { purpose: String(e.purpose), result: String(e.result) }
      if (current && e.purpose === 'archive') current.summary.pickers.push(entry)
      else pendingPickers.push(entry)
      continue
    }
    if (!current) continue
    const s = current.summary
    switch (e.type) {
      case 'screen':
        if (e.to === 'setup' && current.setupEnteredAt === null) current.setupEnteredAt = e.t
        if (e.to === 'sort' && e.from === 'setup' && current.setupEnteredAt !== null && s.setupSeconds === null)
          s.setupSeconds = seconds(e.t - current.setupEnteredAt)
        break
      case 'categories':
        s.customCategoryCount = Number(e.custom ?? 0)
        break
      case 'key_conflict':
        s.setupKeyConflicts++
        break
      case 'assign': {
        s.assigned++
        current.assignTimes.push(e.t)
        const name = String(e.name)
        s.categoryUses[name] = (s.categoryUses[name] ?? 0) + 1
        if (e.category === 'keep' && e.custom) s.keepUsesWithCustom++
        break
      }
      case 'assign_group': {
        const size = Number(e.size)
        s.groupAssigns++
        s.groupPhotos += size
        s.assigned += size
        current.assignTimes.push(e.t)
        const name = String(e.name)
        s.categoryUses[name] = (s.categoryUses[name] ?? 0) + size
        break
      }
      case 'batch': s.batchesDone++; break
      case 'assign_unsorted': s.bulkUnsorted += Number(e.count); break
      case 'undo': s.undo++; break
      case 'reassign': s.reassign++; break
      case 'zoom': s.zoom++; break
      case 'help': s.helpOpens++; current.helpTimes.push(e.t); break
      case 'archive':
        s.archive = { copied: Number(e.copied), moved: Number(e.moved ?? 0), failed: Number(e.failed), simulated: Boolean(e.simulated), stopped: Boolean(e.stopped) }
        break
      case 'note': {
        const tag = String(e.tag)
        s.notes[tag] = (s.notes[tag] ?? 0) + 1
        break
      }
    }
  }
  return sessions.map((w, i) => ({ ...finish(w), index: i + 1 }))
}

export function buildExport(events: readonly LogEvent[], participant: string) {
  return {
    app: 'photo-select',
    participant,
    exportedAt: new Date().toISOString(),
    userAgent: navigator.userAgent,
    sessions: summarize(events),
    events,
  }
}
