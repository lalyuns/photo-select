import type { PhotoEntry, PhotoSource } from '../types/source'
import { readExif } from './exif'
import { thumbBlob } from './imageBlob'

const BURST_GAP = 2000
const SIMILAR_GAP = 60_000
const HASH_THRESHOLD = 10

const CONCURRENCY = 3

interface Info {
  time?: number
  hash?: bigint
  thumbnail?: Blob
}

async function dHash(image: Blob): Promise<bigint> {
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

function hamming(a: bigint, b: bigint): number {
  let x = a ^ b
  let n = 0
  while (x) {
    n += Number(x & 1n)
    x >>= 1n
  }
  return n
}

function needsHash(a: Info, b: Info): boolean {
  if (a.time === undefined || b.time === undefined) return true
  const gap = Math.abs(b.time - a.time)
  return gap > BURST_GAP && gap <= SIMILAR_GAP
}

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

  const toHash = new Set<number>()
  for (let i = 1; i < photos.length; i++) {
    if (needsHash(infos[i - 1], infos[i])) toHash.add(i - 1).add(i)
  }
  total += toHash.size
  onProgress?.(done, total)
  await pool([...toHash], async (i) => {
    try {
      infos[i].hash = await dHash(infos[i].thumbnail ?? (await thumbBlob(await source.getFile(photos[i].id), 160, () => !!signal?.aborted, true)))
    } catch {
    }
    infos[i].thumbnail = undefined
  }, () => onProgress?.(++done, total))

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

