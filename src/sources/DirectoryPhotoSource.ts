import type { PhotoEntry, PhotoSource, ScanResult } from '../types/source'
import { classifyFile, naturalCompare } from './fileNames'

const SCAN_BATCH = 64

export interface DirectoryPhotoSource extends PhotoSource {
  readonly handle: FileSystemDirectoryHandle
}

export function createDirectoryPhotoSource(dir: FileSystemDirectoryHandle): DirectoryPhotoSource {
  const files = new Map<string, FileSystemFileHandle>()

  return {
    label: dir.name,
    handle: dir,

    async scan(): Promise<ScanResult> {
      files.clear()
      const unsupported: Record<string, number> = {}
      const supported: FileSystemFileHandle[] = []

      for await (const entry of dir.values()) {
        if (entry.kind !== 'file') continue
        const kind = classifyFile(entry.name)
        if (kind === 'supported') supported.push(entry)
        else if (kind === 'raw') unsupported[kind] = (unsupported[kind] ?? 0) + 1
      }

      const photos: PhotoEntry[] = []
      for (let i = 0; i < supported.length; i += SCAN_BATCH) {
        const batch = supported.slice(i, i + SCAN_BATCH)
        const infos = await Promise.all(batch.map((h) => h.getFile()))
        infos.forEach((file, j) => {
          files.set(file.name, batch[j])
          photos.push({ id: file.name, name: file.name, size: file.size, lastModified: file.lastModified })
        })
      }

      photos.sort((a, b) => naturalCompare(a.name, b.name))
      return { photos, unsupported }
    },

    async getFile(id: string): Promise<File> {
      const handle = files.get(id)
      if (!handle) throw new Error(`找不到 ${id}，可能已被移動或刪除`)
      return handle.getFile()
    },
  }
}
