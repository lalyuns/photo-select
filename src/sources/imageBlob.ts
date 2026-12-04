// 把照片檔變成瀏覽器能顯示的圖。JPEG／PNG 直接用原檔；HEIC／HIF 交給背景解碼（src/heic/）。
//   quick：馬上能顯示的版本（HEIC 用檔案內嵌的預覽圖，幾十毫秒）
//   full： 清楚的版本（HEIC 要完整解碼，1～3 秒）
//   thumb：縮圖（檢查畫面、連拍比對）
import { decodeHeic, type Priority } from '../heic/heicDecoder'
import { isHeifName } from './fileNames'

/** 大圖最長邊（Retina 螢幕看照片夠清楚，記憶體也不會爆） */
export const FULL_SIZE = 2560

/** 這個瀏覽器能不能直接顯示 HEIC（Safari 可以；Chrome 目前不行）。第一次遇到時試一次 */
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

/** background：連拍分析用，排在畫面要顯示的縮圖後面 */
export function thumbBlob(file: File, width: number, cancelled?: () => boolean, background = false): Promise<Blob> {
  return needsDecoding(file) ? heic(file, 'thumb', width, cancelled, background ? 2 : 1) : Promise.resolve(file)
}
