import { useEffect, useState } from 'react'
import { fullBlob, needsDecoding, quickBlob } from '../sources/imageBlob'
import type { PhotoSource } from '../types/source'

interface Loaded {
  photoId: string
  url: string | null
  error: string | null
}

export function usePhotoUrl(source: PhotoSource | null, photoId: string | undefined, { quick = false } = {}) {
  const [loaded, setLoaded] = useState<Loaded | null>(null)

  useEffect(() => {
    if (!source || !photoId) return
    let cancelled = false
    const created: string[] = []
    const show = (blob: Blob) => {
      if (cancelled) return
      const url = URL.createObjectURL(blob)
      created.push(url)
      setLoaded({ photoId, url, error: null })
    }
    source
      .getFile(photoId)
      .then(async (file) => {
        if (!needsDecoding(file)) return show(file)
        const isCancelled = () => cancelled
        const preview = quickBlob(file, isCancelled)
        if (quick) return show(await preview.catch(() => fullBlob(file, isCancelled)))
        let sharp = false
        preview.then((b) => !sharp && show(b), () => {})
        const full = await fullBlob(file, isCancelled)
        sharp = true
        show(full)
      })
      .catch((e: Error) => {
        if (!cancelled && e.message !== 'dropped') setLoaded({ photoId, url: null, error: e.message })
      })
    return () => {
      cancelled = true
      for (const url of created) URL.revokeObjectURL(url)
    }
  }, [source, photoId, quick])

  const current = loaded && loaded.photoId === photoId ? loaded : null
  return { url: current?.url ?? null, error: current?.error ?? null }
}
