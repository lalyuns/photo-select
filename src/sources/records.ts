// 整理紀錄（老師回饋 2：記錄照片狀態，分類後可以再次編輯）。
// 每個資料夾一筆：每張照片分到哪一類、有沒有歸檔、複本放在哪裡。存在 IndexedDB，只有這台電腦看得到。
// 照片用「檔名 + 大小 + 修改時間」認：檔名一樣但檔案換過，就不套用舊紀錄。
import type { ArchivedInfo } from '../types/model'
import type { PhotoEntry, PhotoSource } from '../types/source'
import { idbDelete, idbGet, idbSet } from './idb'

/** 紀錄清單（開始畫面顯示用，不含每張照片的細節） */
export interface RecordSummary {
  id: string
  kind: 'folder' | 'demo'
  label: string
  /** 示範相冊的 id */
  albumId?: string
  photoCount: number
  sortedCount: number
  archivedCount: number
  /** 上次歸檔到哪裡 */
  targetName?: string
  cursor: number
  /** 書籤照片的 id（下次可以從這張開始） */
  bookmark?: string
  updatedAt: number
}

export interface PhotoRecord {
  /** 大小:修改時間，用來確認是同一張照片 */
  fp: string
  category?: string
  archived?: ArchivedInfo
}

export interface FolderRecord extends RecordSummary {
  photos: Record<string, PhotoRecord>
  /**
   * 資料夾的 handle：只有安裝成 App 時才存，下次可以直接開、不用再選一次。
   * 一般分頁不存：無痕視窗裡把 handle 存進 IndexedDB 可能讓分頁當掉。
   */
  handle?: FileSystemDirectoryHandle
}

const INDEX = 'records'
const MAX_RECORDS = 20
const keyOf = (id: string) => `record:${id}`

export const fingerprint = (p: PhotoEntry) => `${p.size}:${p.lastModified}`

/** 是不是以「安裝的 App」開啟（獨立視窗） */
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
    // 存 handle 失敗（瀏覽器不允許）就不存 handle 再試一次
    if (!record.handle) return
    await idbSet(keyOf(record.id), { ...record, handle: undefined }).catch(() => {})
  }
  const { photos: _photos, handle: _handle, ...summary } = record
  const list = ((await idbGet<RecordSummary[]>(INDEX).catch(() => undefined)) ?? []).filter((r) => r.id !== record.id)
  list.unshift(summary)
  // 太舊的紀錄刪掉，避免越存越多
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

/**
 * 找這個資料夾的紀錄：示範相冊比 id；資料夾比 handle（App 模式）或「名稱一樣、而且有同一批照片」。
 * 回傳紀錄，以及有幾張照片對得上。
 */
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
    // 同名資料夾不一定是同一個：App 模式比 handle，否則至少要有照片對得上
    let same = matched > 0
    if (record.handle && 'handle' in source) {
      same = await record.handle.isSameEntry(source.handle as FileSystemDirectoryHandle).catch(() => same)
    }
    if (same && (!best || matched > best.matched)) best = { record, matched }
  }
  return best
}

/** 把紀錄套到這次掃描到的照片上（只套檔案沒換過的） */
export function applyRecord(record: FolderRecord, photos: PhotoEntry[]) {
  const assignments: Record<string, string> = {}
  const archived: Record<string, ArchivedInfo> = {}
  for (const p of photos) {
    const r = record.photos[p.id]
    if (!r || r.fp !== fingerprint(p)) continue
    if (r.category) assignments[p.id] = r.category
    if (r.archived) archived[p.id] = r.archived
  }
  // 書籤那張還在資料夾裡才算數
  const bookmark = record.bookmark && photos.some((p) => p.id === record.bookmark) ? record.bookmark : null
  return { assignments, archived, bookmark }
}

/** 由目前的整理狀態組出紀錄 */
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
  // 只放了書籤、還沒分類時，也要留一筆，下次才認得出這個資料夾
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

/** 舊版（只能接續一份進度）存的資料轉成紀錄，轉完刪掉 */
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
