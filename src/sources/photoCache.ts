import type { PhotoSource } from '../types/source'
import { fullBlob, needsDecoding, quickBlob } from './imageBlob'

interface Entry {
  quick: Promise<string>
  full: Promise<string>
  urls: string[]
  dropped: boolean
}

export interface PhotoCache {
  keep(ids: string[]): void
  get(id: string): Promise<string>
  getQuick(id: string): Promise<string>
  dispose(): void
}

async function predecode(url: string) {
  try {
    const img = new Image()
    img.src = url
    await img.decode()
  } catch {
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
        URL.revokeObjectURL(url)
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
      return quickBlob(f, isDropped).then(toUrl, () => entry.full)
    })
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

export function windowAround<T>(items: T[], index: number, behind = 1, ahead = 3): T[] {
  const result: T[] = []
  if (items[index] !== undefined) result.push(items[index])
  for (let i = 1; i <= ahead; i++) if (items[index + i] !== undefined) result.push(items[index + i])
  for (let i = 1; i <= behind; i++) if (items[index - i] !== undefined) result.push(items[index - i])
  return result
}
