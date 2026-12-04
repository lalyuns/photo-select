// 整理畫面用：顯示目前這張，同時預載後面 3 張、保留前面 1 張。
// HEIC 先顯示內嵌預覽圖，完整解碼好了再換成清楚的版本。
import { useEffect, useMemo, useState } from 'react'
import { createPhotoCache, windowAround } from '../sources/photoCache'
import type { PhotoEntry, PhotoSource } from '../types/source'

interface Loaded {
  id: string
  url: string | null
  error: string | null
  /** 還在用預覽圖，清楚的版本還沒好 */
  sharpening?: boolean
}

export function usePhotoWindow(source: PhotoSource | null, photos: PhotoEntry[], cursor: number) {
  const cache = useMemo(() => (source ? createPhotoCache(source) : null), [source])
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const currentId = photos[cursor]?.id

  // 換一批照片或離開畫面時，全部釋放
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
        // 完整版解不開但預覽圖有出來：就先用預覽圖
        setLoaded((prev) => (prev?.id === currentId && prev.url ? { ...prev, sharpening: false } : { id: currentId, url: null, error: e.message }))
      })
    return () => {
      cancelled = true
    }
  }, [cache, photos, cursor, currentId])

  // 新的那張還沒好時，繼續顯示上一張（避免畫面閃白），但標記為載入中
  return {
    url: loaded?.url ?? null,
    error: loaded?.id === currentId ? loaded.error : null,
    loading: loaded?.id !== currentId,
    sharpening: loaded?.id === currentId && !!loaded.sharpening,
  }
}
