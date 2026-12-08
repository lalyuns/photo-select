// 全 App 共用的狀態倉庫：資料放這裡，改資料的動作也放這裡。
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { isAssignable, suggestKey } from '../config/keys'
import { logEvent } from '../research/eventLog'
import { isHeifName } from '../sources/fileNames'
import type { ArchivedInfo, AppState, ArchiveSummary, Category, PhotoStatus, Screen, Settings } from '../types/model'
import type { PhotoEntry, PhotoSource } from '../types/source'

// 預設三類；顏色來自 Figma 色點
export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'keep', name: '保留', key: 'Digit1', color: '#28B946', folderName: '保留' },
  { id: 'delete', name: '刪除', key: 'Digit2', color: '#FF3B30', folderName: '待刪除' },
  { id: 'maybe', name: '待考慮', key: 'Digit3', color: '#FF9500', folderName: '待考慮' },
]

export const DEFAULT_SETTINGS: Settings = { soundOn: true, burstGrouping: true, batchOn: true, batchSize: 50, overviewSize: 1 }

/** 每批張數的選項 */
export const BATCH_SIZES = [20, 30, 50, 100]

/** 照片多於這個張數時，才會分批（計畫二） */
export const BATCH_THRESHOLD = 50

/** 不是預設三類的分類有幾個 */
const countCustom = (categories: Category[]) =>
  categories.filter((c) => !DEFAULT_CATEGORIES.some((d) => d.id === c.id)).length

/** 把 n 限制在 0 到 max 之間 */
const clamp = (n: number, max: number) => Math.max(0, Math.min(n, max))

/** 一張照片目前的狀態：未分類／已分類／已歸檔／歸檔後改了分類（待同步） */
export function statusOf(id: string, assignments: Record<string, string>, archived: Record<string, ArchivedInfo>, categories: Category[]): PhotoStatus {
  const category = assignments[id]
  const done = archived[id]
  if (!category) return 'unsorted'
  if (!done) return 'sorted'
  const folder = categories.find((c) => c.id === category)?.folderName
  // 比資料夾名稱：分類改名但資料夾沒變，複本不用搬
  return done.folderName === folder ? 'archived' : 'changed'
}

/** 某張之後（或之前）第一張還沒分類的照片；找不到回傳 -1 */
function findUnsorted(photos: PhotoEntry[], assignments: Record<string, string>, from: number, step: 1 | -1): number {
  for (let i = from; i >= 0 && i < photos.length; i += step) if (!assignments[photos[i].id]) return i
  return -1
}

/** 「只看未分類」模式下的下一張：先往後找，找不到再從頭找 */
function nextUnsorted(photos: PhotoEntry[], assignments: Record<string, string>, from: number): number {
  const after = findUnsorted(photos, assignments, from, 1)
  return after >= 0 ? after : findUnsorted(photos, assignments, 0, 1)
}

/**
 * 分批（計畫二）：每批 size 張，但不把同一組連拍切到兩批。
 * 回傳每一批的起始位置，例如 [0, 50, 102, …]。
 */
export function computeBatches(count: number, size: number | null, groupOf: number[] | null): number[] {
  if (!size || count <= BATCH_THRESHOLD) return [0]
  const starts: number[] = []
  let start = 0
  while (start < count) {
    starts.push(start)
    let end = Math.min(start + size, count)
    // 很長的一組（例如上百張幾乎一樣的截圖）最多延長半批，免得分批失去意義
    const limit = Math.min(count, start + Math.ceil(size * 1.5))
    while (groupOf && end < limit && groupOf[end] === groupOf[end - 1]) end++
    start = end
  }
  return starts
}

/** 第 index 張屬於第幾批（從 0 開始） */
export function batchIndexOf(starts: number[], index: number): number {
  let b = 0
  while (b + 1 < starts.length && starts[b + 1] <= index) b++
  return b
}

/** 第 index 張所在連拍組的所有位置（沒有分組就只有自己） */
export function groupMembers(groupOf: number[] | null, index: number): number[] {
  if (!groupOf || groupOf[index] === undefined) return [index]
  const g = groupOf[index]
  let a = index
  let b = index
  while (a > 0 && groupOf[a - 1] === g) a--
  while (b + 1 < groupOf.length && groupOf[b + 1] === g) b++
  return Array.from({ length: b - a + 1 }, (_, i) => a + i)
}

/** 開啟資料夾時要還原的整理紀錄 */
export interface Restore {
  recordId: string
  assignments: Record<string, string>
  archived: Record<string, ArchivedInfo>
  cursor: number
  /** 書籤照片的 id */
  bookmark?: string | null
}

interface AppActions {
  goTo(screen: Screen): void
  /** 載入一批新照片；有整理紀錄就一起還原 */
  loadPhotos(source: PhotoSource, photos: PhotoEntry[], unsupported?: Record<string, number>, restore?: Restore): void
  /**
   * 換成新的分類設定。被移除的分類，已分進去的照片會變回未分類，
   * 撤回紀錄也會清空（避免撤回到一個不存在的分類）。
   */
  setCategories(categories: Category[]): void
  /** 把目前這張分到某類，並跳下一張 */
  assign(categoryId: string): void
  /** 把目前這張所在的整組連拍分到某類，並跳到這組之後 */
  assignGroup(categoryId: string): void
  /** 在檢查畫面改某張的分類（不跳張，但可以撤回） */
  reassign(photoId: string, categoryId: string): void
  /** 把所有還沒分類的照片分到某類（歸檔前「全部歸入待考慮」） */
  assignAllUnsorted(categoryId: string): void
  /** 撤回上一筆分類 */
  undo(): void
  setArchiveResult(summary: ArchiveSummary): void
  /** 歸檔完成後，記下每張照片的複本放在哪裡 */
  markArchived(entries: Record<string, ArchivedInfo>, removed?: string[]): void
  setSortMode(mode: 'all' | 'unsorted'): void
  /** 在目前這張放書籤；已經是書籤就取消。回傳放了還是取消 */
  toggleBookmark(): boolean
  updateSettings(patch: Partial<Settings>): void
  setGroups(groupOf: number[] | null): void
  setBurstProgress(progress: { done: number; total: number } | null): void
  next(): void
  prev(): void
  jumpTo(index: number): void
}

export const useAppStore = create<AppState & AppActions>()(
  persist(
    (set, get) => ({
      // ---- 初始狀態 ----
      screen: 'start',
      prevScreen: 'start',
      source: null,
      sourceLabel: '',
      photos: [],
      unsupported: {},
      categories: DEFAULT_CATEGORIES,
      assignments: {},
      history: [],
      cursor: 0,
      lastArchive: null,
      recordId: null,
      archived: {},
      sortMode: 'all',
      settings: DEFAULT_SETTINGS,
      groupOf: null,
      burst: null,
      bookmark: null,

      // ---- 動作 ----
      goTo: (screen) => {
        const from = get().screen
        logEvent('screen', { from, to: screen })
        // 離開整理畫面去檢查時，「只看未分類」模式就結束
        set({ screen, prevScreen: from, ...(screen === 'review' || screen === 'start' ? { sortMode: 'all' as const } : {}) })
      },

      loadPhotos: (source, photos, unsupported = {}, restore) => {
        logEvent('session', { source: 'albumId' in source ? 'demo' : 'folder', photoCount: photos.length, heif: photos.filter((p) => isHeifName(p.name)).length, unsupported })
        const restored = Object.keys(restore?.assignments ?? {}).length
        if (restored > 0) logEvent('resume', { restored })
        set({
          source,
          sourceLabel: source.label,
          photos,
          unsupported,
          assignments: restore?.assignments ?? {},
          archived: restore?.archived ?? {},
          history: [],
          cursor: clamp(restore?.cursor ?? 0, photos.length - 1),
          lastArchive: null,
          recordId: restore?.recordId ?? null,
          bookmark: restore?.bookmark ?? null,
          sortMode: 'all',
          groupOf: null,
          burst: null,
        })
      },

      setArchiveResult: (summary) => set({ lastArchive: summary }),

      markArchived: (entries, removed = []) => {
        const archived = { ...get().archived, ...entries }
        for (const id of removed) delete archived[id]
        set({ archived })
      },

      setCategories: (categories) => {
        const { assignments, history } = get()
        logEvent('categories', { count: categories.length, custom: countCustom(categories) })
        const alive = new Set(categories.map((c) => c.id))
        const removed = Object.values(assignments).some((id) => !alive.has(id))
        if (!removed) {
          set({ categories })
          return
        }
        const kept = Object.fromEntries(Object.entries(assignments).filter(([, id]) => alive.has(id)))
        set({ categories, assignments: kept, history: history.length ? [] : history })
      },

      assign: (categoryId) => {
        const { photos, cursor, assignments, history, categories, sortMode } = get()
        const photo = photos[cursor]
        if (!photo) return
        logEvent('assign', {
          index: cursor,
          category: categoryId,
          name: categories.find((c) => c.id === categoryId)?.name,
          custom: countCustom(categories) > 0, // H7：有自訂分類時還按不按「保留」
        })
        const nextAssignments = { ...assignments, [photo.id]: categoryId }
        let nextCursor = clamp(cursor + 1, photos.length - 1)
        if (sortMode === 'unsorted') {
          const n = nextUnsorted(photos, nextAssignments, cursor + 1)
          nextCursor = n >= 0 ? n : cursor
        }
        set({
          assignments: nextAssignments,
          history: [...history, { photoId: photo.id, prev: assignments[photo.id], next: categoryId, cursor }],
          cursor: nextCursor,
        })
      },

      assignGroup: (categoryId) => {
        const { photos, cursor, assignments, history, groupOf, sortMode, categories } = get()
        const members = groupMembers(groupOf, cursor)
        if (members.length <= 1) return get().assign(categoryId)
        logEvent('assign_group', { index: cursor, size: members.length, category: categoryId, name: categories.find((c) => c.id === categoryId)?.name })
        const nextAssignments = { ...assignments }
        const group = members.map((i) => ({ photoId: photos[i].id, prev: assignments[photos[i].id] }))
        for (const i of members) nextAssignments[photos[i].id] = categoryId
        const after = members[members.length - 1] + 1
        let nextCursor = clamp(after, photos.length - 1)
        if (sortMode === 'unsorted') {
          const n = nextUnsorted(photos, nextAssignments, after)
          nextCursor = n >= 0 ? n : cursor
        }
        set({
          assignments: nextAssignments,
          history: [...history, { photoId: photos[cursor].id, prev: assignments[photos[cursor].id], next: categoryId, cursor, group }],
          cursor: nextCursor,
        })
      },

      reassign: (photoId, categoryId) => {
        const { assignments, history, cursor } = get()
        logEvent('reassign', { from: assignments[photoId] ?? null, to: categoryId })
        set({
          assignments: { ...assignments, [photoId]: categoryId },
          history: [...history, { photoId, prev: assignments[photoId], next: categoryId, cursor }],
        })
      },

      assignAllUnsorted: (categoryId) => {
        const { photos, assignments, history, cursor } = get()
        const group = photos.filter((p) => !assignments[p.id]).map((p) => ({ photoId: p.id, prev: undefined }))
        if (group.length === 0) return
        logEvent('assign_unsorted', { count: group.length, category: categoryId })
        const nextAssignments = { ...assignments }
        for (const g of group) nextAssignments[g.photoId] = categoryId
        set({
          assignments: nextAssignments,
          history: [...history, { photoId: group[0].photoId, next: categoryId, cursor, group }],
        })
      },

      undo: () => {
        const { history, assignments } = get()
        const last = history.at(-1)
        if (!last) return
        logEvent('undo', { index: last.cursor })
        const restored = { ...assignments }
        const changes = last.group ?? [{ photoId: last.photoId, prev: last.prev }]
        for (const c of changes) {
          if (c.prev === undefined) delete restored[c.photoId]
          else restored[c.photoId] = c.prev
        }
        set({ assignments: restored, history: history.slice(0, -1), cursor: last.cursor })
      },

      setSortMode: (mode) => {
        const { photos, assignments, cursor } = get()
        if (mode === 'unsorted') {
          const first = nextUnsorted(photos, assignments, cursor)
          set({ sortMode: mode, cursor: first >= 0 ? first : cursor })
        } else set({ sortMode: mode })
      },

      toggleBookmark: () => {
        const { photos, cursor, bookmark } = get()
        const id = photos[cursor]?.id
        if (!id) return false
        const on = bookmark !== id
        set({ bookmark: on ? id : null })
        logEvent('bookmark', { on, index: cursor })
        return on
      },

      updateSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
      setGroups: (groupOf) => set({ groupOf }),
      setBurstProgress: (burst) => set({ burst }),

      next: () =>
        set((s) => {
          if (s.sortMode === 'unsorted') {
            const n = findUnsorted(s.photos, s.assignments, s.cursor + 1, 1)
            return n >= 0 ? { cursor: n } : {}
          }
          return { cursor: clamp(s.cursor + 1, s.photos.length - 1) }
        }),
      prev: () =>
        set((s) => {
          if (s.sortMode === 'unsorted') {
            const n = findUnsorted(s.photos, s.assignments, s.cursor - 1, -1)
            return n >= 0 ? { cursor: n } : {}
          }
          return { cursor: clamp(s.cursor - 1, s.photos.length - 1) }
        }),
      jumpTo: (index) => set((s) => ({ cursor: clamp(index, s.photos.length - 1) })),
    }),
    {
      // 分類設定和使用者偏好存進瀏覽器，下次打開還在（企劃 C4：設定可沿用）
      name: 'photo-select:settings',
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ categories: s.categories, settings: s.settings }),
      // 舊版存的資料沒有 settings，補上預設值；
      // 以前可以設成分類鍵、現在變成保留鍵的（B 書籤、F 全螢幕），自動換成沒用到的鍵
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<AppState>
        let categories = p.categories ?? current.categories
        if (categories.some((c) => !isAssignable(c.key))) {
          const fixed: Category[] = []
          for (const c of categories) {
            if (isAssignable(c.key)) fixed.push(c)
            else fixed.push({ ...c, key: suggestKey([...fixed, ...categories.filter((x) => x.id !== c.id && isAssignable(x.key))], c.id) ?? c.key })
          }
          categories = fixed
        }
        return { ...current, ...p, categories, settings: { ...DEFAULT_SETTINGS, ...(p.settings ?? {}) } }
      },
    },
  ),
)
