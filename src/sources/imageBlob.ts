import { decodeHeic, type Priority } from '../heic/heicDecoder'
import { isHeifName } from './fileNames'

const FULL_SIZE = 2560

let native: Promise<boolean> | null = null
function canShowNatively(file: Blob): Promise<boolean> {
  native ??= createImageBitmap(file, { resizeWidth: 8 }).then(
    (b) => {
      b.close()
      return true
    },
    () => false,
  )
  return native
}

export const needsDecoding = (file: File) => isHeifName(file.name)

async function heic(file: File, mode: 'preview' | 'full' | 'thumb', max: number, cancelled?: () => boolean, priority?: Priority): Promise<Blob> {
  if (await canShowNatively(file)) return file
  return decodeHeic(file, mode, max, cancelled, priority)
}

export function quickBlob(file: File, cancelled?: () => boolean): Promise<Blob> {
  return needsDecoding(file) ? heic(file, 'preview', FULL_SIZE, cancelled) : Promise.resolve(file)
}

export function fullBlob(file: File, cancelled?: () => boolean): Promise<Blob> {
  return needsDecoding(file) ? heic(file, 'full', FULL_SIZE, cancelled) : Promise.resolve(file)
}

export function thumbBlob(file: File, width: number, cancelled?: () => boolean, background = false): Promise<Blob> {
  return needsDecoding(file) ? heic(file, 'thumb', width, cancelled, background ? 2 : 1) : Promise.resolve(file)
}
