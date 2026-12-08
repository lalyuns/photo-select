import type { PhotoEntry, PhotoSource } from './source'

export type Screen = 'start' | 'setup' | 'sort' | 'review' | 'done'

export interface Category {
  id: string
  name: string
  key: string
  color: string
  folderName: string
}

interface HistoryEntry {
  photoId: string
  prev?: string
  next: string
  cursor: number
  group?: { photoId: string; prev?: string }[]
}

export interface ArchivedInfo {
  categoryId: string
  folderName: string
  savedAs: string
  targetName: string
  at: number
}

export type PhotoStatus = 'unsorted' | 'sorted' | 'archived' | 'changed'

export interface Settings {
  soundOn: boolean
  burstGrouping: boolean
  batchOn: boolean
  batchSize: number
  overviewSize: number
}

export interface ArchiveSummary {
  targetName: string
  byFolder: Record<string, number>
  copied: number
  moved: number
  unchanged: number
  skipped: number
  failed: { name: string; reason: string }[]
  stopped: boolean
  simulated: boolean
}

export interface AppState {
  screen: Screen
  prevScreen: Screen
  source: PhotoSource | null
  sourceLabel: string
  photos: PhotoEntry[]
  unsupported: Record<string, number>
  categories: Category[]
  assignments: Record<string, string>
  history: HistoryEntry[]
  cursor: number
  lastArchive: ArchiveSummary | null
  recordId: string | null
  archived: Record<string, ArchivedInfo>
  sortMode: 'all' | 'unsorted'
  settings: Settings
  groupOf: number[] | null
  bookmark: string | null
  burst: { done: number; total: number } | null
}
