import { useEffect, useState } from 'react'
import { isStandalone } from '../sources/records'

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferred: InstallPromptEvent | null = null
const listeners = new Set<() => void>()
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred = e as InstallPromptEvent
    listeners.forEach((fn) => fn())
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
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
    await deferred.userChoice
    deferred = null
    setAvailable(false)
  }

  return { available, install, standalone: isStandalone() }
}
