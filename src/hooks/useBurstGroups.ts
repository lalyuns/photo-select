// 載入照片後在背景分析連拍（計畫五）。分析中可以照常整理，做完才出現「連拍」提示。
import { useEffect } from 'react'
import { burstStats, detectBursts } from '../sources/burst'
import { logEvent } from '../research/eventLog'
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
    const started = performance.now()
    let last = 0
    setBurstProgress({ done: 0, total: photos.length })
    detectBursts(source, photos, {
      signal: controller.signal,
      onProgress: (done, total) => {
        // 每 25 張更新一次畫面就好
        if (done - last >= 25 || done === total) {
          last = done
          setBurstProgress({ done, total })
        }
      },
    }).then(
      (groupOf) => {
        setGroups(groupOf)
        setBurstProgress(null)
        logEvent('burst', { photoCount: photos.length, ...burstStats(groupOf), ms: Math.round(performance.now() - started) })
      },
      () => setBurstProgress(null), // 中斷或失敗：不分組，照常整理
    )
    return () => controller.abort()
  }, [source, photos, enabled])
}
