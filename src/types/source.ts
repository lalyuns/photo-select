export interface PhotoEntry {
  id: string
  name: string
  size: number
  lastModified: number
}

export interface ScanResult {
  photos: PhotoEntry[]
  unsupported: Record<string, number>
}

export interface PhotoSource {
  readonly label: string
  scan(): Promise<ScanResult>
  getFile(id: string): Promise<File>
}

export interface ArchiveTarget {
  copy(file: File, folderName: string): Promise<string>
  removeCopy?(folderName: string, name: string, size: number): Promise<boolean>
}
