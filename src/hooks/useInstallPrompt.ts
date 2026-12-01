// 「安裝成 App」（老師回饋 1）：Chrome 判斷可以安裝時會發 beforeinstallprompt，
// 我們先攔下來，等使用者按按鈕再跳出 Chrome 的安裝視窗。已經是 App 視窗就不顯示按鈕。
import { useEffect, useState } from 'react'
import { logEvent } from '../research/eventLog'
import { isStandalone } from '../sources/records'

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

// 事件可能在畫面出現前就發了，所以在模組層先接住
let deferred: InstallPromptEvent | null = null
const listeners = new Set<() => void>()
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault() // 不要讓 Chrome 自己跳提示，改由我們的按鈕觸發
    deferred = e as InstallPromptEvent
    listeners.forEach((fn) => fn())
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    logEvent('note', { tag: 'installed' })
    listeners.forEach((fn) => fn())
  })
}

export function useInstallPrompt() {
  const [available, setAvailable] = useState(() => deferred !== null && !isStandalone())
  useEffect(() => {
    const update = () => setAvailable(deferred !== null && !isStandalone())
    listeners.add(update)
    return () => void listeners.delete(update)
  }, [])

  async function install() {
    if (!deferred) return
    await deferred.prompt()
    const { outcome } = await deferred.userChoice
    logEvent('note', { tag: `install_${outcome}` })
    deferred = null
    setAvailable(false)
  }

  return { available, install, standalone: isStandalone() }
}
