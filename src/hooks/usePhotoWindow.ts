import { useEffect, useMemo, useState } from 'react'
import { createPhotoCache, windowAround } from '../sources/photoCache'
import type { PhotoEntry, PhotoSource } from '../types/source'

interface Loaded {
  id: string
  url: string | null
  error: string | null
  sharpening?: boolean
}

export function usePhotoWindow(source: PhotoSource | null, photos: PhotoEntry[], cursor: number) {
  const cache = useMemo(() => (source ? createPhotoCache(source) : null), [source])
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const currentId = photos[cursor]?.id

  useEffect(() => () => cache?.dispose(), [cache])

  useEffect(() => {
    if (!cache || !currentId) return
    cache.keep(windowAround(photos, cursor).map((p) => p.id))
    let cancelled = false
    let sharp = false
    cache
      .getQuick(currentId)
      .then((url) => {
        if (!cancelled && !sharp) setLoaded({ id: currentId, url, error: null, sharpening: true })
      })
      .catch(() => {})
    cache
      .get(currentId)
      .then((url) => {
        sharp = true
        if (!cancelled) setLoaded({ id: currentId, url, error: null })
      })
      .catch((e: Error) => {
        if (cancelled || e.message === 'dropped') return
        setLoaded((prev) => (prev?.id === currentId && prev.url ? { ...prev, sharpening: false } : { id: currentId, url: null, error: e.message }))
      })
    return () => {
      cancelled = true
    }
  }, [cache, photos, cursor, currentId])

  return {
    url: loaded?.url ?? null,
    error: loaded?.id === currentId ? loaded.error : null,
    loading: loaded?.id !== currentId,
    sharpening: loaded?.id === currentId && !!loaded.sharpening,
  }
}
