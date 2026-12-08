import type { Category } from '../types/model'

const RESERVED_CODES: ReadonlySet<string> = new Set([
  'Space',
  'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
  'Escape',
  'KeyZ',
  'Slash',
  'KeyB',
  'KeyF',
  'Enter', 'Tab', 'Backspace',
])

const RESERVED_USE: Record<string, string> = {
  Space: '放大', ArrowLeft: '切換照片', ArrowRight: '切換照片', ArrowUp: '切換照片', ArrowDown: '切換照片',
  Escape: '關閉', Tab: '總覽', KeyZ: '撤回', Slash: '說明', KeyB: '書籤', KeyF: '全螢幕', Enter: '確認',
}

export function reservedReason(code: string): string {
  const use = RESERVED_USE[code]
  return use ? `${keyLabel(code)} 是「${use}」鍵，請換一個` : `${keyLabel(code)} 不能用，請用 A–Z 或 0–9`
}

export function normalizeCode(code: string): string {
  const m = /^Numpad(\d)$/.exec(code)
  return m ? `Digit${m[1]}` : code
}

export function isAssignable(code: string): boolean {
  return /^(Key[A-Z]|Digit\d)$/.test(code) && !RESERVED_CODES.has(code)
}

const SPECIAL_LABELS: Record<string, string> = {
  Space: '空白鍵', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓',
  Escape: 'Esc', Slash: '?', Enter: 'Enter', Tab: 'Tab', Backspace: 'Delete',
}

export function keyLabel(code: string): string {
  if (code.startsWith('Key')) return code.slice(3)
  if (code.startsWith('Digit')) return code.slice(5)
  return SPECIAL_LABELS[code] ?? code
}

export function findConflict(
  categories: Category[],
  code: string,
  exceptId?: string,
): Category | undefined {
  return categories.find((c) => c.key === code && c.id !== exceptId)
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}

export type KeyAction =
  | { type: 'assign'; categoryId: string; group: boolean }
  | { type: 'undo' }
  | { type: 'bookmark' }
  | { type: 'fullscreen' }
  | { type: 'overview' }
  | { type: 'next' }
  | { type: 'prev' }
  | { type: 'zoom' }
  | { type: 'close' }
  | { type: 'help' }

export function resolveKey(e: KeyboardEvent, categories: Category[]): KeyAction | null {
  if (e.isComposing || e.key === 'Process') return null
  if (isTypingTarget(e.target)) return null

  if (e.code === 'KeyZ' && !e.shiftKey && !e.altKey && !e.ctrlKey) return { type: 'undo' }

  if (e.metaKey || e.ctrlKey || e.altKey) return null

  if (e.key === '?') return { type: 'help' }

  switch (e.code) {
    case 'ArrowRight': return { type: 'next' }
    case 'ArrowLeft': return { type: 'prev' }
    case 'Space': return { type: 'zoom' }
    case 'Escape': return { type: 'close' }
    case 'Tab': return e.shiftKey ? null : { type: 'overview' }
  }

  const code = normalizeCode(e.code)
  const category = categories.find((c) => c.key === code)
  if (category) return { type: 'assign', categoryId: category.id, group: e.shiftKey }
  if (code === 'KeyB' && !e.shiftKey) return { type: 'bookmark' }
  if (code === 'KeyF' && !e.shiftKey) return { type: 'fullscreen' }
  return null
}

const SUGGEST_ORDER = [
  'KeyG', 'KeyH', 'KeyJ', 'KeyD', 'KeyS', 'KeyA', 'KeyK', 'KeyL',
  'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyE', 'KeyW', 'KeyQ', 'KeyI', 'KeyO', 'KeyP',
  'KeyC', 'KeyV', 'KeyN', 'KeyM', 'KeyX',
  'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0',
]

export function suggestKey(categories: Category[], exceptId?: string): string | undefined {
  return SUGGEST_ORDER.find((code) => isAssignable(code) && !findConflict(categories, code, exceptId))
}
