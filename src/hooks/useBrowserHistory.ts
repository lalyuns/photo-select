import { useEffect } from 'react'
import { useAppStore } from '../store/useAppStore'
import type { Screen } from '../types/model'

export function useBrowserHistory() {
  useEffect(() => {
    let fromPop = false
    history.replaceState({ screen: useAppStore.getState().screen }, '')
    const unsubscribe = useAppStore.subscribe((s, prev) => {
      if (s.screen === prev.screen) return
      if (fromPop) fromPop = false
      else history.pushState({ screen: s.screen }, '')
    })
    function onPop(e: PopStateEvent) {
      const { source, screen: now, goTo } = useAppStore.getState()
      const wanted = (e.state?.screen as Screen | undefined) ?? 'start'
      const screen = wanted !== 'start' && !source ? 'start' : wanted
      if (screen === now) return
      fromPop = true
      goTo(screen)
    }
    window.addEventListener('popstate', onPop)
    return () => {
      unsubscribe()
      window.removeEventListener('popstate', onPop)
    }
  }, [])
}
