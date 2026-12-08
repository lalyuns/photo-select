type FsPermissionMode = 'read' | 'readwrite'

interface FileSystemHandle {
  queryPermission(options?: { mode?: FsPermissionMode }): Promise<PermissionState>
  requestPermission(options?: { mode?: FsPermissionMode }): Promise<PermissionState>
}

interface DirectoryPickerOptions {
  id?: string
  mode?: FsPermissionMode
  startIn?: FileSystemHandle | 'desktop' | 'documents' | 'downloads' | 'music' | 'pictures' | 'videos'
}

interface Window {
  showDirectoryPicker?(options?: DirectoryPickerOptions): Promise<FileSystemDirectoryHandle>
}
