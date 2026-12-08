import type { ArchivedInfo } from '../types/model'
import type { PhotoEntry, PhotoSource } from '../types/source'
import { idbDelete, idbGet, idbSet } from './idb'

export interface RecordSummary {
  id: string
  kind: 'folder' | 'demo'
  label: string
  albumId?: string
  photoCount: number
  sortedCount: number
  archivedCount: number
  targetName?: string
  cursor: number
  bookmark?: string
  updatedAt: number
}

interface PhotoRecord {
  fp: string
  category?: string
  archived?: ArchivedInfo
}

export interface FolderRecord extends RecordSummary {
  photos: Record<string, PhotoRecord>
  handle?: FileSystemDirectoryHandle
}

const INDEX = 'records'
const MAX_RECORDS = 20
const keyOf = (id: string) => `record:${id}`

const fingerprint = (p: PhotoEntry) => `${p.size}:${p.lastModified}`

export function isStandalone(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches
}

export async function listRecords(): Promise<RecordSummary[]> {
  await migrateOldProgress()
  const list = (await idbGet<RecordSummary[]>(INDEX).catch(() => undefined)) ?? []
  return [...list].sort((a, b) => b.updatedAt - a.updatedAt)
}

export const getRecord = (id: string) => idbGet<FolderRecord>(keyOf(id)).catch(() => undefined)

export async function saveRecord(record: FolderRecord) {
  try {
    await idbSet(keyOf(record.id), record)
  } catch {
    if (!record.handle) return
    await idbSet(keyOf(record.id), { ...record, handle: undefined }).catch(() => {})
  }
  const { photos: _photos, handle: _handle, ...summary } = record
  const list = ((await idbGet<RecordSummary[]>(INDEX).catch(() => undefined)) ?? []).filter((r) => r.id !== record.id)
  list.unshift(summary)
  for (const old of list.splice(MAX_RECORDS)) await idbDelete(keyOf(old.id)).catch(() => {})
  await idbSet(INDEX, list).catch(() => {})
}

export async function deleteRecord(id: string) {
  await idbDelete(keyOf(id)).catch(() => {})
  const list = ((await idbGet<RecordSummary[]>(INDEX).catch(() => undefined)) ?? []).filter((r) => r.id !== id)
  await idbSet(INDEX, list).catch(() => {})
}

export const newRecordId = () =>
  typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`

export async function findRecord(source: PhotoSource, photos: PhotoEntry[]): Promise<{ record: FolderRecord; matched: number } | null> {
  const list = await listRecords()
  const fps = new Map(photos.map((p) => [p.id, fingerprint(p)]))
  let best: { record: FolderRecord; matched: number } | null = null
  for (const summary of list) {
    if ('albumId' in source) {
      if (summary.kind !== 'demo' || summary.albumId !== String(source.albumId)) continue
    } else if (summary.kind !== 'folder' || summary.label !== source.label) continue
    const record = await getRecord(summary.id)
    if (!record) continue
    let matched = 0
    for (const [id, r] of Object.entries(record.photos)) if (fps.get(id) === r.fp) matched++
    let same = matched > 0
    if (record.handle && 'handle' in source) {
      same = await record.handle.isSameEntry(source.handle as FileSystemDirectoryHandle).catch(() => same)
    }
    if (same && (!best || matched > best.matched)) best = { record, matched }
  }
  return best
}

export function applyRecord(record: FolderRecord, photos: PhotoEntry[]) {
  const assignments: Record<string, string> = {}
  const archived: Record<string, ArchivedInfo> = {}
  for (const p of photos) {
    const r = record.photos[p.id]
    if (!r || r.fp !== fingerprint(p)) continue
    if (r.category) assignments[p.id] = r.category
    if (r.archived) archived[p.id] = r.archived
  }
  const bookmark = record.bookmark && photos.some((p) => p.id === record.bookmark) ? record.bookmark : null
  return { assignments, archived, bookmark }
}

export function buildRecord(input: {
  id: string
  source: PhotoSource
  photos: PhotoEntry[]
  assignments: Record<string, string>
  archived: Record<string, ArchivedInfo>
  cursor: number
  bookmark?: string | null
}): FolderRecord {
  const { id, source, photos, assignments, archived, cursor, bookmark } = input
  const entries: Record<string, PhotoRecord> = {}
  let sortedCount = 0
  let archivedCount = 0
  let targetName: string | undefined
  let latest = 0
  for (const p of photos) {
    const category = assignments[p.id]
    const done = archived[p.id]
    if (!category && !done) continue
    entries[p.id] = { fp: fingerprint(p), category, archived: done }
    if (category) sortedCount++
    if (done) {
      archivedCount++
      if (done.at >= latest) {
        latest = done.at
        targetName = done.targetName
      }
    }
  }
  const marked = bookmark ? photos.find((p) => p.id === bookmark) : undefined
  if (marked && !entries[marked.id]) entries[marked.id] = { fp: fingerprint(marked) }
  const isDemo = 'albumId' in source
  return {
    id,
    kind: isDemo ? 'demo' : 'folder',
    label: source.label,
    albumId: isDemo ? String(source.albumId) : undefined,
    photoCount: photos.length,
    sortedCount,
    archivedCount,
    targetName,
    cursor,
    bookmark: bookmark ?? undefined,
    updatedAt: Date.now(),
    photos: entries,
    handle: !isDemo && isStandalone() && 'handle' in source ? (source.handle as FileSystemDirectoryHandle) : undefined,
  }
}

async function migrateOldProgress() {
  const old = await idbGet<{
    savedAt: number; kind: 'folder' | 'demo'; albumId?: string; label: string; photoCount: number; cursor: number
    assignments: Record<string, string>; fingerprints: Record<string, string>
  }>('progress').catch(() => undefined)
  if (!old) return
  await idbDelete('progress').catch(() => {})
  const photos: Record<string, PhotoRecord> = {}
  for (const [id, category] of Object.entries(old.assignments)) photos[id] = { fp: old.fingerprints[id], category }
  const id = newRecordId()
  const record: FolderRecord = {
    id, kind: old.kind, label: old.label, albumId: old.albumId, photoCount: old.photoCount,
    sortedCount: Object.keys(photos).length, archivedCount: 0, cursor: old.cursor, updatedAt: old.savedAt, photos,
  }
  await idbSet(keyOf(id), record).catch(() => {})
  const list = (await idbGet<RecordSummary[]>(INDEX).catch(() => undefined)) ?? []
  const { photos: _p, ...summary } = record
  await idbSet(INDEX, [summary, ...list]).catch(() => {})
}
