// libheif-js 沒有附型別；我們只用到底層的 C 函式（Emscripten 匯出）。
declare module 'libheif-js/libheif-wasm/libheif-bundle.mjs' {
  export interface LibHeif {
    HEAPU8: Uint8Array
    HEAP32: Int32Array
    HEAPU32: Uint32Array
    _malloc(size: number): number
    _free(ptr: number): void
    _heif_context_alloc(): number
    _heif_context_free(ctx: number): void
    _heif_context_read_from_memory_without_copy(err: number, ctx: number, data: number, size: number, options: number): void
    _heif_context_get_primary_image_handle(err: number, ctx: number, out: number): void
    _heif_image_handle_release(handle: number): void
    _heif_image_handle_get_width(handle: number): number
    _heif_image_handle_get_height(handle: number): number
    _heif_image_handle_get_number_of_thumbnails(handle: number): number
    _heif_image_handle_get_list_of_thumbnail_IDs(handle: number, ids: number, count: number): number
    _heif_image_handle_get_thumbnail(err: number, handle: number, id: number, out: number): void
    _heif_decode_image(err: number, handle: number, out: number, colorspace: number, chroma: number, options: number): void
    _heif_image_release(image: number): void
    _heif_image_get_width(image: number, channel: number): number
    _heif_image_get_height(image: number, channel: number): number
    _heif_image_get_plane_readonly2(image: number, channel: number, stride: number): number
  }
  const factory: (options?: Record<string, unknown>) => LibHeif | Promise<LibHeif>
  export default factory
}
