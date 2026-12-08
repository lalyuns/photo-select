import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { isAssignable, suggestKey } from '../config/keys'
import type { ArchivedInfo, AppState, ArchiveSummary, Category, PhotoStatus, Screen, Settings } from '../types/model'
import type { PhotoEntry, PhotoSource } from '../types/source'

export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'keep', name: '保留', key: 'Digit1', color: '#28B946', folderName: '保留' },
  { id: 'delete', name: '刪除', key: 'Digit2', color: '#FF3B30', folderName: '待刪除' },
  { id: 'maybe', name: '待考慮', key: 'Digit3', color: '#FF9500', folderName: '待考慮' },
]

const DEFAULT_SETTINGS: Settings = { soundOn: true, burstGrouping: true, batchOn: true, batchSize: 50, overviewSize: 1 }

export const BATCH_SIZES = [20, 30, 50, 100]

export const BATCH_THRESHOLD = 50

const clamp = (n: number, max: number) => Math.max(0, Math.min(n, max))

export function statusOf(id: string, assignments: Record<string, string>, archived: Record<string, ArchivedInfo>, categories: Category[]): PhotoStatus {
  const category = assignments[id]
  const done = archived[id]
  if (!category) return 'unsorted'
  if (!done) return 'sorted'
  const folder = categories.find((c) => c.id === category)?.folderName
  return done.folderName === folder ? 'archived' : 'changed'
}

function findUnsorted(photos: PhotoEntry[], assignments: Record<string, string>, from: number, step: 1 | -1): number {
  for (let i = from; i >= 0 && i < photos.length; i += step) if (!assignments[photos[i].id]) return i
  return -1
}

export function nextUnsorted(photos: PhotoEntry[], assignments: Record<string, string>, from: number): number {
  const after = findUnsorted(photos, assignments, from, 1)
  return after >= 0 ? after : findUnsorted(photos, assignments, 0, 1)
}

export function computeBatches(count: number, size: number | null, groupOf: number[] | null): number[] {
  if (!size || count <= BATCH_THRESHOLD) return [0]
  const starts: number[] = []
  let start = 0
  while (start < count) {
    starts.push(start)
    let end = Math.min(start + size, count)
    const limit = Math.min(count, start + Math.ceil(size * 1.5))
    while (groupOf && end < limit && groupOf[end] === groupOf[end - 1]) end++
    start = end
  }
  return starts
}

export function batchIndexOf(starts: number[], index: number): number {
  let b = 0
  while (b + 1 < starts.length && starts[b + 1] <= index) b++
  return b
}

export function groupMembers(groupOf: number[] | null, index: number): number[] {
  if (!groupOf || groupOf[index] === undefined) return [index]
  const g = groupOf[index]
  let a = index
  let b = index
  while (a > 0 && groupOf[a - 1] === g) a--
  while (b + 1 < groupOf.length && groupOf[b + 1] === g) b++
  return Array.from({ length: b - a + 1 }, (_, i) => a + i)
}

interface Restore {
  recordId: string
  assignments: Record<string, string>
  archived: Record<string, ArchivedInfo>
  cursor: number
  bookmark?: string | null
}

interface AppActions {
  goTo(screen: Screen): void
  loadPhotos(source: PhotoSource, photos: PhotoEntry[], unsupported?: Record<string, number>, restore?: Restore): void
  setCategories(categories: Category[]): void
  assign(categoryId: string): void
  assignGroup(categoryId: string): void
  reassign(photoId: string, categoryId: string): void
  assignAllUnsorted(categoryId: string): void
  undo(): void
  setArchiveResult(summary: ArchiveSummary): void
  markArchived(entries: Record<string, ArchivedInfo>, removed?: string[]): void
  setSortMode(mode: 'all' | 'unsorted'): void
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

      goTo: (screen) => {
        const from = get().screen
        set({ screen, prevScreen: from, ...(screen === 'review' || screen === 'start' ? { sortMode: 'all' as const } : {}) })
      },

      loadPhotos: (source, photos, unsupported = {}, restore) => {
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
        const { photos, cursor, assignments, history, sortMode } = get()
        const photo = photos[cursor]
        if (!photo) return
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
        const { photos, cursor, assignments, history, groupOf, sortMode } = get()
        const members = groupMembers(groupOf, cursor)
        if (members.length <= 1) return get().assign(categoryId)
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
        set({
          assignments: { ...assignments, [photoId]: categoryId },
          history: [...history, { photoId, prev: assignments[photoId], next: categoryId, cursor }],
        })
      },

      assignAllUnsorted: (categoryId) => {
        const { photos, assignments, history, cursor } = get()
        const group = photos.filter((p) => !assignments[p.id]).map((p) => ({ photoId: p.id, prev: undefined }))
        if (group.length === 0) return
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
      name: 'photo-select:settings',
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ categories: s.categories, settings: s.settings }),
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
