import { useEffect, useState } from 'react'
import type { ThumbnailCache } from '../sources/thumbnails'

export function useThumb(thumbs: ThumbnailCache | null, id: string) {
  const [state, setState] = useState<{ id: string; url?: string; failed?: boolean } | null>(null)
  useEffect(() => {
    if (!thumbs) return
    let alive = true
    thumbs.get(id).then(
      (url) => alive && setState({ id, url }),
      (e: Error) => alive && e.message !== 'disposed' && setState({ id, failed: true }),
    )
    return () => {
      alive = false
    }
  }, [thumbs, id])
  return state?.id === id ? state : null
}
