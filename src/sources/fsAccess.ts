export function supportsFolderAccess(): boolean {
  return typeof window.showDirectoryPicker === 'function'
}

export async function pickDirectory(
  purpose: 'source' | 'archive',
): Promise<FileSystemDirectoryHandle | null> {
  if (!window.showDirectoryPicker) throw new Error('這個瀏覽器不支援選擇資料夾，請改用 Chrome。')
  try {
    return await window.showDirectoryPicker(
      purpose === 'source'
        ? { id: 'photo-source', mode: 'read', startIn: 'pictures' }
        : { id: 'photo-archive', mode: 'readwrite', startIn: 'pictures' },
    )
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return null
    throw e
  }
}

export async function ensurePermission(
  handle: FileSystemHandle,
  mode: FsPermissionMode,
): Promise<boolean> {
  if ((await handle.queryPermission({ mode })) === 'granted') return true
  return (await handle.requestPermission({ mode })) === 'granted'
}

export async function isSameOrInside(
  source: FileSystemDirectoryHandle,
  target: FileSystemDirectoryHandle,
): Promise<boolean> {
  if (await source.isSameEntry(target)) return true
  return (await source.resolve(target)) !== null
}
