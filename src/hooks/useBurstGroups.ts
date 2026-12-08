import { useEffect } from 'react'
import { detectBursts } from '../sources/burst'
import { useAppStore } from '../store/useAppStore'

export function useBurstGroups() {
  const source = useAppStore((s) => s.source)
  const photos = useAppStore((s) => s.photos)
  const enabled = useAppStore((s) => s.settings.burstGrouping)

  useEffect(() => {
    const { setGroups, setBurstProgress } = useAppStore.getState()
    if (!source || photos.length < 2 || !enabled) {
      setGroups(null)
      setBurstProgress(null)
      return
    }
    const controller = new AbortController()
    let last = 0
    setBurstProgress({ done: 0, total: photos.length })
    detectBursts(source, photos, {
      signal: controller.signal,
      onProgress: (done, total) => {
        if (done - last >= 25 || done === total) {
          last = done
          setBurstProgress({ done, total })
        }
      },
    }).then(
      (groupOf) => {
        setGroups(groupOf)
        setBurstProgress(null)
      },
      () => setBurstProgress(null),
    )
    return () => controller.abort()
  }, [source, photos, enabled])
}
