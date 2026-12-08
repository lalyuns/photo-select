import type { PhotoSource } from '../types/source'
import { readExif } from './exif'
import { needsDecoding, thumbBlob } from './imageBlob'

export interface ThumbnailCache {
  get(id: string): Promise<string>
  dispose(): void
}

export function createThumbnailCache(source: PhotoSource, { width = 500, max = 240, concurrency = 3, embedded = false, newestFirst = false } = {}): ThumbnailCache {
  const cache = new Map<string, Promise<string>>()
  const urls = new Map<string, string>()
  const queue: (() => void)[] = []
  let running = 0
  let generation = 0

  function schedule<T>(task: () => Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      const run = () => {
        running++
        task().then(resolve, reject).finally(() => {
          running--
          ;(newestFirst ? queue.pop() : queue.shift())?.()
        })
      }
      if (running < concurrency) run()
      else queue.push(run)
    })
  }

  async function make(id: string): Promise<string> {
    const startedIn = generation
    const file = await source.getFile(id)
    let canvas: OffscreenCanvas | null = null
    if (embedded && !needsDecoding(file)) canvas = await fromEmbedded(file).catch(() => null)
    if (!canvas) {
      const image = await thumbBlob(file, width, () => startedIn !== generation)
      const bitmap = await createImageBitmap(image, { resizeWidth: width, resizeQuality: 'medium' })
      canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
      canvas.getContext('2d')?.drawImage(bitmap, 0, 0)
      bitmap.close()
    }
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 })
    const url = URL.createObjectURL(blob)
    if (startedIn !== generation) {
      URL.revokeObjectURL(url)
      throw new Error('disposed')
    }
    urls.set(id, url)
    return url
  }

  function evict() {
    while (cache.size > max) {
      const oldest = cache.keys().next().value as string
      cache.delete(oldest)
      const url = urls.get(oldest)
      if (url) URL.revokeObjectURL(url)
      urls.delete(oldest)
    }
  }

  return {
    get(id) {
      let promise = cache.get(id)
      if (promise) {
        cache.delete(id)
        cache.set(id, promise)
        return promise
      }
      promise = schedule(() => make(id))
      promise.catch(() => cache.delete(id))
      cache.set(id, promise)
      evict()
      return promise
    },
    dispose() {
      generation++
      for (const url of urls.values()) URL.revokeObjectURL(url)
      urls.clear()
      cache.clear()
      queue.length = 0
    },
  }
}

async function fromEmbedded(file: File): Promise<OffscreenCanvas | null> {
  const { thumbnail, orientation = 1 } = await readExif(file)
  if (!thumbnail) return null
  const bitmap = await createImageBitmap(thumbnail, { imageOrientation: 'none' })
  const turned = orientation >= 5
  const canvas = new OffscreenCanvas(turned ? bitmap.height : bitmap.width, turned ? bitmap.width : bitmap.height)
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const w = bitmap.width
  const h = bitmap.height
  switch (orientation) {
    case 3: ctx.setTransform(-1, 0, 0, -1, w, h); break
    case 6: ctx.setTransform(0, 1, -1, 0, h, 0); break
    case 8: ctx.setTransform(0, -1, 1, 0, 0, w); break
  }
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()
  return canvas
}
