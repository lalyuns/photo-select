import type { PhotoEntry, PhotoSource, ScanResult } from '../types/source'
import { demoUrl, type DemoAlbum } from './demoAlbums'
import { summarizeNames } from './fileNames'

export interface MockPhotoSource extends PhotoSource {
  readonly albumId: string
}

export function createMockPhotoSource(album: DemoAlbum): MockPhotoSource {
  return {
    label: album.label,
    albumId: album.id,

    async scan(): Promise<ScanResult> {
      const { supported, unsupported } = summarizeNames(album.files)
      const photos: PhotoEntry[] = supported.map((name) => ({
        id: name,
        name: name.split('/').pop() ?? name,
        size: 0,
        lastModified: 0,
      }))
      return { photos, unsupported }
    },

    async getFile(id: string): Promise<File> {
      const res = await fetch(demoUrl(id))
      if (!res.ok) throw new Error(`找不到示範照片 public/demo/${id}`)
      const blob = await res.blob()
      return new File([blob], id, { type: blob.type })
    },
  }
}
