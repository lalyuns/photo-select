import { useEffect, useState } from 'react'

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
    }
  }

  return { on, toggle, supported: typeof document !== 'undefined' && !!document.fullscreenEnabled }
}
