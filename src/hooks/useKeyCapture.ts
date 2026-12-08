import { useEffect, useRef } from 'react'
import { normalizeCode } from '../config/keys'

const MODIFIERS = new Set(['ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight', 'CapsLock'])

export function useKeyCapture(active: boolean, onKey: (code: string) => void, onCancel: () => void) {
  const handlers = useRef({ onKey, onCancel })
  useEffect(() => {
    handlers.current = { onKey, onCancel }
  })

  useEffect(() => {
    if (!active) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.isComposing || MODIFIERS.has(e.code)) return
      e.preventDefault()
      e.stopPropagation()
      if (e.code === 'Escape') handlers.current.onCancel()
      else handlers.current.onKey(normalizeCode(e.code))
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [active])
}
