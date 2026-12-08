import factory, { type LibHeif } from 'libheif-js/libheif-wasm/libheif-bundle.mjs'

export interface HeicRequest {
  id: number
  file: Blob
  mode: 'preview' | 'thumb' | 'full'
  max: number
}
export type HeicResponse = { id: number; blob: Blob } | { id: number; error: string }

const RGB = 1
const RGBA = 11
const INTERLEAVED = 10

let libPromise: Promise<LibHeif> | null = null
function getLib(): Promise<LibHeif> {
  libPromise ??= new Promise((resolve) => {
    const module = factory({ onRuntimeInitialized: () => queueMicrotask(() => resolve(Promise.resolve(module))) })
  })
  return libPromise
}

function check(lib: LibHeif, err: number) {
  const code = lib.HEAP32[err >> 2]
  if (!code) return
  const sub = lib.HEAP32[(err >> 2) + 1]
  let p = lib.HEAPU32[(err >> 2) + 2]
  let message = ''
  while (p && lib.HEAPU8[p] && message.length < 300) message += String.fromCharCode(lib.HEAPU8[p++])
  throw Object.assign(new Error(message || `libheif error ${code}`), { code, sub })
}

function open(lib: LibHeif, bytes: Uint8Array) {
  const data = lib._malloc(bytes.length)
  lib.HEAPU8.set(bytes, data)
  const ctx = lib._heif_context_alloc()
  const err = lib._malloc(16)
  const out = lib._malloc(4)
  const handles: number[] = []
  const close = () => {
    for (const h of handles) lib._heif_image_handle_release(h)
    lib._heif_context_free(ctx)
    lib._free(data)
    lib._free(err)
    lib._free(out)
  }
  try {
    lib._heif_context_read_from_memory_without_copy(err, ctx, data, bytes.length, 0)
    check(lib, err)
    lib._heif_context_get_primary_image_handle(err, ctx, out)
    check(lib, err)
    const primary = lib.HEAPU32[out >> 2]
    handles.push(primary)
    const count = lib._heif_image_handle_get_number_of_thumbnails(primary)
    const ids = lib._malloc(4 * Math.max(1, count))
    lib._heif_image_handle_get_list_of_thumbnail_IDs(primary, ids, count)
    const thumbs: { handle: number; width: number; height: number }[] = []
    for (let i = 0; i < count; i++) {
      lib._heif_image_handle_get_thumbnail(err, primary, lib.HEAPU32[(ids >> 2) + i], out)
      if (lib.HEAP32[err >> 2]) continue
      const handle = lib.HEAPU32[out >> 2]
      handles.push(handle)
      thumbs.push({ handle, width: lib._heif_image_handle_get_width(handle), height: lib._heif_image_handle_get_height(handle) })
    }
    lib._free(ids)
    return { primary, thumbs, close }
  } catch (e) {
    close()
    throw e
  }
}

function decode(lib: LibHeif, handle: number, crop?: { width: number; height: number }): ImageData {
  const err = lib._malloc(16)
  const out = lib._malloc(4)
  const stride = lib._malloc(4)
  try {
    lib._heif_decode_image(err, handle, out, RGB, RGBA, 0)
    check(lib, err)
    const image = lib.HEAPU32[out >> 2]
    try {
      const fullW = lib._heif_image_get_width(image, INTERLEAVED)
      const fullH = lib._heif_image_get_height(image, INTERLEAVED)
      const w = Math.min(crop?.width ?? fullW, fullW)
      const h = Math.min(crop?.height ?? fullH, fullH)
      const plane = lib._heif_image_get_plane_readonly2(image, INTERLEAVED, stride)
      const rowBytes = lib.HEAPU32[stride >> 2]
      const pixels = new Uint8ClampedArray(w * h * 4)
      for (let y = 0; y < h; y++) pixels.set(lib.HEAPU8.subarray(plane + y * rowBytes, plane + y * rowBytes + w * 4), y * w * 4)
      return new ImageData(pixels, w, h)
    } finally {
      lib._heif_image_release(image)
    }
  } finally {
    lib._free(err)
    lib._free(out)
    lib._free(stride)
  }
}

function patchSize(bytes: Uint8Array, width: number, height: number, newW: number, newH: number): Uint8Array | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const limit = Math.min(bytes.length - 20, 512 * 1024)
  for (let i = 4; i < limit; i++) {
    if (bytes[i] === 0x69 && bytes[i + 1] === 0x73 && bytes[i + 2] === 0x70 && bytes[i + 3] === 0x65 &&
        view.getUint32(i + 8) === width && view.getUint32(i + 12) === height) {
      const copy = bytes.slice()
      const v = new DataView(copy.buffer)
      v.setUint32(i + 8, newW)
      v.setUint32(i + 12, newH)
      return copy
    }
  }
  return null
}

const roundUp = (n: number, m: number) => Math.ceil(n / m) * m

function decodeThumb(lib: LibHeif, bytes: Uint8Array, width: number, height: number, pick: (h: ReturnType<typeof open>) => number): ImageData {
  const file = open(lib, bytes)
  try {
    return decode(lib, pick(file))
  } catch (e) {
    if ((e as { sub?: number }).sub !== 129) throw e
  } finally {
    file.close()
  }
  for (const m of [64, 32, 16, 8]) {
    const patched = patchSize(bytes, width, height, roundUp(width, m), roundUp(height, m))
    if (!patched) break
    const retry = open(lib, patched)
    try {
      return decode(lib, pick(retry), { width, height })
    } catch {
    } finally {
      retry.close()
    }
  }
  throw new Error('preview not decodable')
}

async function toJpeg(image: ImageData, max: number, quality: number): Promise<Blob> {
  const scale = Math.min(1, max / Math.max(image.width, image.height))
  const w = Math.max(1, Math.round(image.width * scale))
  const h = Math.max(1, Math.round(image.height * scale))
  const bitmap = await createImageBitmap(image, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' })
  const canvas = new OffscreenCanvas(w, h)
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0)
  bitmap.close()
  return canvas.convertToBlob({ type: 'image/jpeg', quality })
}

async function handle(req: HeicRequest): Promise<Blob> {
  const lib = await getLib()
  const bytes = new Uint8Array(await req.file.arrayBuffer())

  if (req.mode !== 'full') {
    const info = open(lib, bytes)
    const sizes = info.thumbs.map((t, i) => ({ i, width: t.width, height: t.height, long: Math.max(t.width, t.height) }))
    info.close()
    sizes.sort((a, b) => a.long - b.long)
    const candidates = req.mode === 'preview' ? [...sizes].reverse() : [...sizes.filter((s) => s.long >= req.max), ...[...sizes].reverse()]
    for (const s of candidates) {
      try {
        const image = decodeThumb(lib, bytes, s.width, s.height, (f) => f.thumbs[s.i].handle)
        return await toJpeg(image, req.max, req.mode === 'thumb' ? 0.8 : 0.9)
      } catch {
      }
    }
  }

  const file = open(lib, bytes)
  let image: ImageData
  try {
    image = decode(lib, file.primary)
  } finally {
    file.close()
  }
  return toJpeg(image, req.max, req.mode === 'thumb' ? 0.8 : 0.92)
}

self.onmessage = async (event: MessageEvent<HeicRequest>) => {
  const req = event.data
  try {
    const blob = await handle(req)
    ;(self as unknown as Worker).postMessage({ id: req.id, blob } satisfies HeicResponse)
  } catch (e) {
    ;(self as unknown as Worker).postMessage({ id: req.id, error: e instanceof Error ? e.message : String(e) } satisfies HeicResponse)
  }
}
