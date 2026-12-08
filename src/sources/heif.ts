interface HeifItem {
  id: number
  type: string
  extents: { offset: number; length: number }[]
}

export function isHeifHeader(view: DataView): boolean {
  if (view.byteLength < 12) return false
  const type = String.fromCharCode(view.getUint8(4), view.getUint8(5), view.getUint8(6), view.getUint8(7))
  if (type !== 'ftyp') return false
  const brand = String.fromCharCode(view.getUint8(8), view.getUint8(9), view.getUint8(10), view.getUint8(11))
  return ['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'mif1', 'msf1'].includes(brand)
}

const fourcc = (v: DataView, at: number) =>
  String.fromCharCode(v.getUint8(at), v.getUint8(at + 1), v.getUint8(at + 2), v.getUint8(at + 3))

function readUint(v: DataView, at: number, n: number): number {
  if (n === 0) return 0
  if (n === 4) return v.getUint32(at)
  if (n === 8) return v.getUint32(at) * 2 ** 32 + v.getUint32(at + 4)
  if (n === 2) return v.getUint16(at)
  throw new Error('bad size')
}

function* boxes(v: DataView, start: number, end: number): Generator<{ type: string; body: number; end: number }> {
  let at = start
  while (at + 8 <= end) {
    let size = v.getUint32(at)
    const type = fourcc(v, at + 4)
    let header = 8
    if (size === 1) {
      size = readUint(v, at + 8, 8)
      header = 16
    } else if (size === 0) size = end - at
    if (size < header) return
    yield { type, body: at + header, end: Math.min(at + size, end) }
    at += size
  }
}

function parseHeifItems(v: DataView): HeifItem[] | null {
  let meta: { body: number; end: number } | null = null
  for (const box of boxes(v, 0, v.byteLength)) {
    if (box.type === 'meta') {
      meta = box
      break
    }
  }
  if (!meta) return null
  const types = new Map<number, string>()
  const items: HeifItem[] = []
  for (const box of boxes(v, meta.body + 4, meta.end)) {
    if (box.type === 'iinf') {
      const version = v.getUint8(box.body)
      const countSize = version === 0 ? 2 : 4
      for (const infe of boxes(v, box.body + 4 + countSize, box.end)) {
        if (infe.type !== 'infe') continue
        const ver = v.getUint8(infe.body)
        if (ver < 2) continue
        const idSize = ver === 2 ? 2 : 4
        const id = readUint(v, infe.body + 4, idSize)
        types.set(id, fourcc(v, infe.body + 4 + idSize + 2))
      }
    } else if (box.type === 'iloc') {
      let at = box.body
      const version = v.getUint8(at)
      at += 4
      const sizes1 = v.getUint8(at)
      const sizes2 = v.getUint8(at + 1)
      at += 2
      const offsetSize = sizes1 >> 4
      const lengthSize = sizes1 & 15
      const baseSize = sizes2 >> 4
      const indexSize = version === 1 || version === 2 ? sizes2 & 15 : 0
      const count = version < 2 ? v.getUint16(at) : v.getUint32(at)
      at += version < 2 ? 2 : 4
      for (let i = 0; i < count; i++) {
        const id = version < 2 ? v.getUint16(at) : v.getUint32(at)
        at += version < 2 ? 2 : 4
        let method = 0
        if (version === 1 || version === 2) {
          method = v.getUint16(at) & 15
          at += 2
        }
        at += 2
        const base = readUint(v, at, baseSize)
        at += baseSize
        const extentCount = v.getUint16(at)
        at += 2
        const extents: HeifItem['extents'] = []
        for (let e = 0; e < extentCount; e++) {
          at += indexSize
          const offset = readUint(v, at, offsetSize)
          at += offsetSize
          const length = readUint(v, at, lengthSize)
          at += lengthSize
          extents.push({ offset: base + offset, length })
        }
        if (method === 0) items.push({ id, type: '', extents })
      }
    }
  }
  for (const item of items) item.type = types.get(item.id) ?? ''
  return items
}

export async function readHeifExif(file: Blob, head: DataView): Promise<DataView | null> {
  let view = head
  let items: HeifItem[] | null = null
  try {
    items = parseHeifItems(view)
  } catch {
    view = new DataView(await file.slice(0, 1024 * 1024).arrayBuffer())
    items = parseHeifItems(view)
  }
  const exif = items?.find((i) => i.type === 'Exif')
  if (!exif || exif.extents.length !== 1) return null
  const { offset, length } = exif.extents[0]
  if (length < 10 || length > 4 * 1024 * 1024) return null
  const data = new DataView(await file.slice(offset, offset + length).arrayBuffer())
  const skip = 4 + data.getUint32(0)
  if (skip + 8 > data.byteLength) return null
  return new DataView(data.buffer, data.byteOffset + skip, data.byteLength - skip)
}
