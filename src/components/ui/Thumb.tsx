import { useThumb } from '../../hooks/useThumb'
import type { ThumbnailCache } from '../../sources/thumbnails'

export function Thumb({ thumbs, id, blank }: { thumbs: ThumbnailCache | null; id: string; blank: string }) {
  const thumb = useThumb(thumbs, id)
  return thumb?.url ? <img src={thumb.url} alt="" draggable={false} /> : <span className={blank} />
}
