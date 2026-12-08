// App 裡所有資料的「長相」。只有型別，沒有邏輯。
import type { PhotoEntry, PhotoSource } from './source'

/** 目前顯示哪個畫面（對應設計稿 A 選資料夾、B 設定、C 整理、D 檢查、完成） */
export type Screen = 'start' | 'setup' | 'sort' | 'review' | 'done'

/** 一個分類 */
export interface Category {
  id: string
  /** 顯示名稱，例如「朋友美照」 */
  name: string
  /** 快捷鍵，一律存 KeyboardEvent.code，例如 'Digit1'、'KeyF' */
  key: string
  /** 色點顏色，例如 '#34C759' */
  color: string
  /** 歸檔時的資料夾名稱（「刪除」對應「待刪除」） */
  folderName: string
}

/** 一筆分類操作，撤回時用 */
export interface HistoryEntry {
  photoId: string
  /** 這次操作之前的分類；原本沒分過就是 undefined */
  prev?: string
  /** 這次分到的分類 */
  next: string
  /** 操作當下停在第幾張，撤回時跳回這裡 */
  cursor: number
  /** 整組連拍一起分類時，同組其他照片原本的分類（撤回時一起還原） */
  group?: { photoId: string; prev?: string }[]
}

/** 一張照片「已經歸檔過」的紀錄：複本放在哪裡 */
export interface ArchivedInfo {
  /** 歸檔當時的分類 */
  categoryId: string
  /** 複本所在的分類資料夾 */
  folderName: string
  /** 複本的檔名（同名時可能被改成「IMG_1 2.jpg」） */
  savedAs: string
  /** 存到哪個資料夾（使用者選的儲存位置） */
  targetName: string
  /** 歸檔時間 */
  at: number
}

/** 照片目前的狀態（檢查畫面、整理畫面顯示用） */
export type PhotoStatus = 'unsorted' | 'sorted' | 'archived' | 'changed'

/** 使用者偏好，存在瀏覽器，下次沿用 */
export interface Settings {
  /** 分類時播放短音 */
  soundOn: boolean
  /** AI 連拍分組 */
  burstGrouping: boolean
  /** 照片多於 50 張時分批整理 */
  batchOn: boolean
  /** 每批幾張 */
  batchSize: number
  /** 總覽畫面縮圖大小（OVERVIEW_SIZES 的第幾個） */
  overviewSize: number
}

/** 上一次歸檔的結果，完成畫面用 */
export interface ArchiveSummary {
  /** 存到哪個資料夾（使用者選的那個） */
  targetName: string
  /** 每個分類資料夾複製了幾張 */
  byFolder: Record<string, number>
  copied: number
  /** 改了分類、複本從舊資料夾搬到新資料夾的張數 */
  moved: number
  /** 已經歸檔在正確位置、這次跳過的張數 */
  unchanged: number
  /** 沒有分類、所以沒複製的張數 */
  skipped: number
  failed: { name: string; reason: string }[]
  /** 被使用者中途停止 */
  stopped: boolean
  /** 沒有真的寫檔（瀏覽器不支援時的示範模式） */
  simulated: boolean
}

/** 整個 App 的狀態 */
export interface AppState {
  screen: Screen
  /** 上一個畫面：設定畫面用它判斷是「開始前設定」還是「整理到一半回來改」 */
  prevScreen: Screen
  /** 目前這批照片的來源（示範相冊或真資料夾）；不會存進瀏覽器 */
  source: PhotoSource | null
  /** 相冊名稱，顯示在左上角 */
  sourceLabel: string
  photos: PhotoEntry[]
  /** 掃描時跳過的不支援格式，例如 { heic: 412, raw: 800 }（H6 的數據） */
  unsupported: Record<string, number>
  categories: Category[]
  /** 照片 id → 分類 id；沒分過的照片不會出現在這裡 */
  assignments: Record<string, string>
  history: HistoryEntry[]
  /** 目前看第幾張，從 0 開始 */
  cursor: number
  lastArchive: ArchiveSummary | null
  /** 這個資料夾的整理紀錄 id（存在 IndexedDB） */
  recordId: string | null
  /** 照片 id → 歸檔紀錄；沒歸檔過的不會出現在這裡 */
  archived: Record<string, ArchivedInfo>
  /** all：逐張看全部；unsorted：只看還沒分類的（檢查畫面的「逐張處理」） */
  sortMode: 'all' | 'unsorted'
  settings: Settings
  /** 連拍分組：每張照片所屬的組號（和 photos 同順序）；還沒分析完是 null */
  groupOf: number[] | null
  /** 書籤：使用者標記「下次從這張開始」的照片 id */
  bookmark: string | null
  /** 連拍分析進度 */
  burst: { done: number; total: number } | null
}
