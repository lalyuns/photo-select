const HEIF = new Set(['heic', 'heif', 'hif'])
const SUPPORTED = new Set(['jpg', 'jpeg', 'png', ...HEIF])
const RAW = new Set(['arw', 'cr2', 'cr3', 'nef', 'raf', 'dng', 'orf', 'rw2'])

export type FileKind = 'supported' | 'raw' | 'other' | 'hidden'

export const isHeifName = (name: string) => HEIF.has(extOf(name))

function extOf(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
}

export function classifyFile(name: string): FileKind {
  if (name.startsWith('.')) return 'hidden'
  const ext = extOf(name)
  if (SUPPORTED.has(ext)) return 'supported'
  if (RAW.has(ext)) return 'raw'
  return 'other'
}

export function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
}

export function summarizeNames(names: string[]): {
  supported: string[]
  unsupported: Record<string, number>
} {
  const supported: string[] = []
  const unsupported: Record<string, number> = {}
  for (const name of names) {
    const kind = classifyFile(name)
    if (kind === 'supported') supported.push(name)
    else if (kind === 'raw') unsupported[kind] = (unsupported[kind] ?? 0) + 1
  }
  supported.sort(naturalCompare)
  return { supported, unsupported }
}

export function uniqueName(name: string, taken: Set<string>): string {
  const dot = name.lastIndexOf('.')
  const base = dot > 0 ? name.slice(0, dot) : name
  const ext = dot > 0 ? name.slice(dot) : ''
  let candidate = name
  let n = 2
  while (taken.has(candidate.toLowerCase())) {
    candidate = `${base} ${n}${ext}`
    n++
  }
  taken.add(candidate.toLowerCase())
  return candidate
}

export function formatUnsupported(unsupported: Record<string, number>): string {
  const labels: Record<string, string> = { heic: 'HEIC', raw: 'RAW' }
  return Object.entries(unsupported)
    .filter(([, n]) => n > 0)
    .map(([kind, n]) => `${labels[kind] ?? kind.toUpperCase()} ${n} 個`)
    .join('、')
}

export function folderNameError(name: string): string | null {
  const trimmed = name.trim()
  if (!trimmed) return '資料夾名稱不能空白'
  if (/[/\\:*?"<>|]/.test(trimmed)) return '資料夾名稱不能有 / \\ : * ? " < > |'
  if (trimmed.startsWith('.')) return '資料夾名稱不能用 . 開頭'
  if (trimmed.length > 100) return '資料夾名稱太長'
  return null
}
