// AI 連拍分組（計畫五，階段一＋二）：不用下載模型，全部在本機算。
// 階段一：EXIF 拍攝時間，前後兩張相差 2 秒內 → 同一組連拍。
// 階段二：畫面相似度（dHash：把照片縮成 9×8 灰階，比相鄰像素的明暗），
//        時間相差 60 秒內（或沒有時間）而且畫面很像 → 也算同一組。
import type { PhotoEntry, PhotoSource } from '../types/source'
import { readExif } from './exif'
import { thumbBlob } from './imageBlob'

/** 相差幾毫秒內直接算連拍 */
export const BURST_GAP = 2000
/** 相差幾毫秒內才比畫面 */
export const SIMILAR_GAP = 60_000
/** 64 個位元裡最多幾個不同算「很像」 */
export const HASH_THRESHOLD = 10

/** 同時處理幾張；解整張照片很吃 CPU，留一些給正在看的照片 */
const CONCURRENCY = 3

interface Info {
  time?: number
  hash?: bigint
  thumbnail?: Blob
}

/** 9×8 灰階 → 64 位元的 dHash */
export async function dHash(image: Blob): Promise<bigint> {
  const bitmap = await createImageBitmap(image, { resizeWidth: 36, resizeHeight: 32, resizeQuality: 'medium' })
  const canvas = new OffscreenCanvas(9, 8)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('no canvas')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, 9, 8)
  bitmap.close()
  const { data } = ctx.getImageData(0, 0, 9, 8)
  const gray = (x: number, y: number) => {
    const i = (y * 9 + x) * 4
    return data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114
  }
  let hash = 0n
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) hash = (hash << 1n) | (gray(x, y) < gray(x + 1, y) ? 1n : 0n)
  return hash
}

export function hamming(a: bigint, b: bigint): number {
  let x = a ^ b
  let n = 0
  while (x) {
    n += Number(x & 1n)
    x >>= 1n
  }
  return n
}

/** 相鄰兩張要不要比畫面：時間差在 2～60 秒之間，或不知道時間 */
function needsHash(a: Info, b: Info): boolean {
  if (a.time === undefined || b.time === undefined) return true
  const gap = Math.abs(b.time - a.time)
  return gap > BURST_GAP && gap <= SIMILAR_GAP
}

/**
 * 分析一批照片，回傳每張的組號（相鄰、同組的組號一樣）。
 * onProgress 回報進度；signal 中斷時丟出 AbortError。
 */
export async function detectBursts(
  source: PhotoSource,
  photos: PhotoEntry[],
  options: { onProgress?(done: number, total: number): void; signal?: AbortSignal } = {},
): Promise<number[]> {
  const { onProgress, signal } = options
  const infos: Info[] = new Array(photos.length)
  const check = () => {
    if (signal?.aborted) throw new DOMException('aborted', 'AbortError')
  }

  /** 開 CONCURRENCY 個工人，把 items 一個個做完 */
  async function pool(items: number[], work: (i: number) => Promise<void>, onDone: () => void) {
    let next = 0
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, async () => {
      while (next < items.length) {
        check()
        await work(items[next++])
        onDone()
      }
    }))
  }

  // 第一輪：讀每張的拍攝時間和內嵌縮圖（只讀檔案開頭，很快）
  let done = 0
  let total = photos.length
  await pool(photos.map((_, i) => i), async (i) => {
    try {
      const exif = await readExif(await source.getFile(photos[i].id))
      infos[i] = { time: exif.time, thumbnail: exif.thumbnail }
    } catch {
      infos[i] = {}
    }
  }, () => onProgress?.(++done, total))

  // 第二輪：只替「需要比畫面」的照片算雜湊（有內嵌縮圖用縮圖，沒有就縮小整張，比較慢），一樣並行
  const toHash = new Set<number>()
  for (let i = 1; i < photos.length; i++) {
    if (needsHash(infos[i - 1], infos[i])) toHash.add(i - 1).add(i)
  }
  total += toHash.size
  onProgress?.(done, total)
  await pool([...toHash], async (i) => {
    try {
      // HEIC 沒有 JPEG 小縮圖，用內嵌預覽圖（背景解碼）
      infos[i].hash = await dHash(infos[i].thumbnail ?? (await thumbBlob(await source.getFile(photos[i].id), 160, () => !!signal?.aborted, true)))
    } catch {
      // 讀不到就不比，當作不同組
    }
    infos[i].thumbnail = undefined // 用完就放掉
  }, () => onProgress?.(++done, total))

  // 第三輪：相鄰兩張要不要連在一起
  const groupOf = new Array<number>(photos.length).fill(0)
  let group = 0
  for (let i = 1; i < photos.length; i++) {
    const a = infos[i - 1]
    const b = infos[i]
    let linked = a.time !== undefined && b.time !== undefined && Math.abs(b.time - a.time) <= BURST_GAP
    if (!linked && a.hash !== undefined && b.hash !== undefined && needsHash(a, b)) {
      linked = hamming(a.hash, b.hash) <= HASH_THRESHOLD
    }
    if (!linked) group++
    groupOf[i] = group
  }
  return groupOf
}

/** 統計：有幾組連拍（兩張以上）、共幾張 */
export function burstStats(groupOf: number[]) {
  const sizes = new Map<number, number>()
  for (const g of groupOf) sizes.set(g, (sizes.get(g) ?? 0) + 1)
  let groups = 0
  let photos = 0
  for (const n of sizes.values()) if (n > 1) {
    groups++
    photos += n
  }
  return { groups, photos }
}
