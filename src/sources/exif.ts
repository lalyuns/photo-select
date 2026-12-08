// 讀 EXIF（計畫五）：拍攝時間、相機存在檔案裡的小縮圖。
// 只讀檔案開頭一小段，不解整張照片，三千張也很快。PNG 沒有 EXIF，兩個都回傳 undefined。
// HEIC／HIF 的 Exif 放在另一個位置，用 heif.ts 找出來；它沒有 JPEG 小縮圖，只回傳時間。
import { isHeifHeader, readHeifExif } from './heif'

export interface ExifInfo {
  /** 拍攝時間（毫秒，只拿來比前後兩張差幾秒） */
  time?: number
  /** 相機存的小縮圖（通常 160×120） */
  thumbnail?: Blob
  /** 照片方向（1 正常、3 轉 180°、6 順時針 90°、8 逆時針 90°）；小縮圖要照這個轉 */
  orientation?: number
}

const HEAD = 96 * 1024

export async function readExif(file: File): Promise<ExifInfo> {
  let buf = new DataView(await file.slice(0, HEAD).arrayBuffer())
  if (isHeifHeader(buf)) {
    const tiff = await readHeifExif(file, buf).catch(() => null)
    return tiff ? { time: parseTiff(tiff, 0, tiff.byteLength).time } : {}
  }
  if (buf.byteLength < 4 || buf.getUint16(0) !== 0xffd8) return {} // 不是 JPEG
  let pos = 2
  while (pos + 4 <= buf.byteLength) {
    const marker = buf.getUint16(pos)
    if ((marker & 0xff00) !== 0xff00 || marker === 0xffda) break // 到影像資料了，沒有 EXIF
    const length = buf.getUint16(pos + 2)
    if (marker === 0xffe1 && isExifHeader(buf, pos + 4)) {
      const end = pos + 2 + length
      // APP1 比讀進來的還長：補讀
      if (end > buf.byteLength) buf = new DataView(await file.slice(0, end).arrayBuffer())
      return parseTiff(buf, pos + 10, end)
    }
    pos += 2 + length
  }
  return {}
}

function isExifHeader(v: DataView, at: number) {
  return at + 6 <= v.byteLength && v.getUint32(at) === 0x45786966 && v.getUint16(at + 4) === 0 // "Exif\0\0"
}

function parseTiff(v: DataView, start: number, end: number): ExifInfo {
  const little = v.getUint16(start) === 0x4949 // "II" = little endian
  const u16 = (o: number) => v.getUint16(start + o, little)
  const u32 = (o: number) => v.getUint32(start + o, little)
  const inRange = (o: number, n: number) => o >= 0 && start + o + n <= end

  /** 讀一個 IFD：tag → 值（數字或字串），以及下一個 IFD 的位置 */
  function readIfd(offset: number) {
    const tags = new Map<number, number | string>()
    if (!inRange(offset, 2)) return { tags, next: 0 }
    const count = u16(offset)
    for (let i = 0; i < count; i++) {
      const e = offset + 2 + i * 12
      if (!inRange(e, 12)) break
      const tag = u16(e)
      const type = u16(e + 2)
      const n = u32(e + 4)
      if (type === 2) {
        // ASCII：超過 4 bytes 時存的是位置
        const at = n > 4 ? u32(e + 8) : e + 8
        if (inRange(at, n)) {
          let text = ''
          for (let k = 0; k < n - 1; k++) text += String.fromCharCode(v.getUint8(start + at + k))
          tags.set(tag, text)
        }
      } else if (type === 3) tags.set(tag, u16(e + 8))
      else if (type === 4) tags.set(tag, u32(e + 8))
    }
    const nextAt = offset + 2 + count * 12
    return { tags, next: inRange(nextAt, 4) ? u32(nextAt) : 0 }
  }

  const info: ExifInfo = {}
  const ifd0 = readIfd(u32(4))
  const exifPointer = ifd0.tags.get(0x8769)
  if (typeof exifPointer === 'number') {
    const exif = readIfd(exifPointer).tags
    info.time = parseTime(exif.get(0x9003), exif.get(0x9291))
  }
  info.time ??= parseTime(ifd0.tags.get(0x0132)) // 沒有拍攝時間就用 DateTime
  const orientation = ifd0.tags.get(0x0112)
  if (typeof orientation === 'number') info.orientation = orientation
  if (ifd0.next) {
    const ifd1 = readIfd(ifd0.next).tags
    const at = ifd1.get(0x0201)
    const len = ifd1.get(0x0202)
    if (typeof at === 'number' && typeof len === 'number' && len > 0 && inRange(at, len)) {
      info.thumbnail = new Blob([new Uint8Array(v.buffer as ArrayBuffer, v.byteOffset + start + at, len)], { type: 'image/jpeg' })
    }
  }
  return info
}

/** "2024:07:15 14:03:22" + 次秒 "37" → 毫秒 */
function parseTime(text?: number | string, subSec?: number | string): number | undefined {
  if (typeof text !== 'string') return undefined
  const m = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/.exec(text)
  if (!m) return undefined
  const [, y, mo, d, h, mi, s] = m.map(Number)
  const fraction = typeof subSec === 'string' && /^\d+$/.test(subSec.trim()) ? Number(`0.${subSec.trim()}`) : 0
  return Date.UTC(y, mo - 1, d, h, mi, s) + Math.round(fraction * 1000)
}
