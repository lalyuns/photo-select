// 照片預載快取：只保留目前這張附近的幾張，其他的立刻釋放記憶體。
// 三千張的資料夾也只會同時佔用 4～5 張照片的記憶體。
// HEIC／HIF 有兩個版本：quick（內嵌預覽，馬上有）和 full（完整解碼，要等一下）；JPEG 兩個是同一個。
import type { PhotoSource } from '../types/source'
import { fullBlob, needsDecoding, quickBlob } from './imageBlob'

interface Entry {
  quick: Promise<string>
  full: Promise<string>
  urls: string[]
  dropped: boolean
}

export interface PhotoCache {
  /** 只保留這些 id，其他的釋放；還沒載入的開始載入 */
  keep(ids: string[]): void
  /** 清楚的版本（已經解碼完成，顯示時不會閃） */
  get(id: string): Promise<string>
  /** 馬上能顯示的版本（HEIC 是內嵌預覽圖；其他格式和 get 一樣） */
  getQuick(id: string): Promise<string>
  /** 全部釋放（換一批照片或離開畫面時） */
  dispose(): void
}

/** 讓 <img> 先在背景解碼，真正顯示時就不用等 */
async function predecode(url: string) {
  try {
    const img = new Image()
    img.src = url
    await img.decode()
  } catch {
    // 解碼失敗（檔案壞掉）還是回傳網址，讓畫面自己顯示錯誤
  }
}

export function createPhotoCache(source: PhotoSource): PhotoCache {
  const entries = new Map<string, Entry>()

  function load(id: string): Entry {
    const existing = entries.get(id)
    if (existing) return existing
    const entry: Entry = { dropped: false, urls: [], quick: Promise.resolve(''), full: Promise.resolve('') }
    const isDropped = () => entry.dropped

    async function toUrl(blob: Blob): Promise<string> {
      const url = URL.createObjectURL(blob)
      await predecode(url)
      if (entry.dropped) {
        URL.revokeObjectURL(url) // 載入期間已經被丟掉了
        throw new Error('dropped')
      }
      entry.urls.push(url)
      return url
    }

    const file = source.getFile(id)
    entry.full = file.then(async (f) => {
      if (!needsDecoding(f)) return toUrl(f)
      return toUrl(await fullBlob(f, isDropped))
    })
    entry.quick = file.then(async (f) => {
      if (!needsDecoding(f)) return entry.full
      // 預覽圖解不開就等完整版
      return quickBlob(f, isDropped).then(toUrl, () => entry.full)
    })
    // 避免「未處理的錯誤」警告；呼叫 get() 的人仍會收到錯誤
    entry.full.catch(() => {})
    entry.quick.catch(() => {})
    entries.set(id, entry)
    return entry
  }

  function drop(id: string, entry: Entry) {
    entry.dropped = true
    for (const url of entry.urls) URL.revokeObjectURL(url)
    entries.delete(id)
  }

  return {
    keep(ids) {
      const wanted = new Set(ids)
      for (const [id, entry] of entries) if (!wanted.has(id)) drop(id, entry)
      for (const id of ids) load(id)
    },
    get(id) {
      return load(id).full
    },
    getQuick(id) {
      return load(id).quick
    },
    dispose() {
      for (const [id, entry] of entries) drop(id, entry)
    },
  }
}

/** 目前這張附近要保留哪些：前 behind 張 + 自己 + 後 ahead 張（自己排第一個先載入） */
export function windowAround<T>(items: T[], index: number, behind = 1, ahead = 3): T[] {
  const result: T[] = []
  if (items[index] !== undefined) result.push(items[index])
  for (let i = 1; i <= ahead; i++) if (items[index + i] !== undefined) result.push(items[index + i])
  for (let i = 1; i <= behind; i++) if (items[index - i] !== undefined) result.push(items[index - i])
  return result
}
