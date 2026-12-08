import type { ArchiveTarget } from '../types/source'
import { uniqueName } from './fileNames'

interface Folder {
  handle: FileSystemDirectoryHandle
  taken: Set<string>
}

export interface DirectoryArchiveTarget extends ArchiveTarget {
  readonly handle: FileSystemDirectoryHandle
}

export function createDirectoryArchiveTarget(root: FileSystemDirectoryHandle): DirectoryArchiveTarget {
  const folders = new Map<string, Promise<Folder>>()

  function openFolder(name: string): Promise<Folder> {
    let folder = folders.get(name)
    if (!folder) {
      folder = (async () => {
        const handle = await root.getDirectoryHandle(name, { create: true })
        const taken = new Set<string>()
        for await (const existing of handle.keys()) taken.add(existing.toLowerCase())
        return { handle, taken }
      })()
      folders.set(name, folder)
    }
    return folder
  }

  return {
    handle: root,

    async copy(file: File, folderName: string): Promise<string> {
      const folder = await openFolder(folderName)
      const savedAs = uniqueName(file.name, folder.taken)
      try {
        const target = await folder.handle.getFileHandle(savedAs, { create: true })
        const writable = await target.createWritable()
        await file.stream().pipeTo(writable)
        return savedAs
      } catch (e) {
        folder.taken.delete(savedAs.toLowerCase())
        await folder.handle.removeEntry(savedAs).catch(() => {})
        throw e
      }
    },

    async removeCopy(folderName: string, name: string, size: number): Promise<boolean> {
      try {
        const dir = await root.getDirectoryHandle(folderName)
        const file = await (await dir.getFileHandle(name)).getFile()
        if (file.size !== size) return false
        await dir.removeEntry(name)
        ;(await folders.get(folderName))?.taken.delete(name.toLowerCase())
        return true
      } catch {
        return false
      }
    },
  }
}
