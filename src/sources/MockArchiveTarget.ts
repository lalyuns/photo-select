import type { ArchiveTarget } from '../types/source'
import { uniqueName } from './fileNames'

export interface MockCopyRecord {
  folder: string
  savedAs: string
  size: number
}

export function createMockArchiveTarget(): { target: ArchiveTarget; records: MockCopyRecord[] } {
  const folders = new Map<string, Set<string>>()
  const records: MockCopyRecord[] = []

  const target: ArchiveTarget = {
    async copy(file, folderName) {
      let taken = folders.get(folderName)
      if (!taken) {
        taken = new Set()
        folders.set(folderName, taken)
      }
      const savedAs = uniqueName(file.name, taken)
      records.push({ folder: folderName, savedAs, size: file.size })
      return savedAs
    },
    async removeCopy(folderName, name, size) {
      const i = records.findIndex((r) => r.folder === folderName && r.savedAs === name && r.size === size)
      if (i < 0) return false
      records.splice(i, 1)
      folders.get(folderName)?.delete(name.toLowerCase())
      return true
    },
  }

  return { target, records }
}
