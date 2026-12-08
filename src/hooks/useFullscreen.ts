// 全螢幕：把整個照片篩選器撐滿螢幕（網址列、分頁都藏起來），按 Esc 離開。
import { useEffect, useState } from 'react'
import { logEvent } from '../research/eventLog'

export function useFullscreen() {
  const [on, setOn] = useState(() => typeof document !== 'undefined' && !!document.fullscreenElement)
  useEffect(() => {
    const update = () => setOn(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', update)
    return () => document.removeEventListener('fullscreenchange', update)
  }, [])

  function toggle() {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    else {
      void document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {})
      logEvent('note', { tag: 'fullscreen' })
    }
  }

  return { on, toggle, supported: typeof document !== 'undefined' && !!document.fullscreenEnabled }
}
