// 連拍比較（計畫五）：按 Shift 打開，列出整組小圖。
// 點小圖或按 ← → 切換、看大圖，每張可以分到不同類；小圖外框是目前的分類色。
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { ThumbnailCache } from '../../sources/thumbnails'
import type { Category } from '../../types/model'
import type { PhotoEntry } from '../../types/source'
import styles from './BurstStrip.module.css'

interface Props {
  /** 這組連拍在 photos 裡的位置 */
  members: number[]
  photos: PhotoEntry[]
  cursor: number
  assignments: Record<string, string>
  categories: Category[]
  thumbs: ThumbnailCache | null
  onPick(index: number): void
  onClose(): void
}

export function BurstStrip({ members, photos, cursor, assignments, categories, thumbs, onPick, onClose }: Props) {
  const colorOf = new Map(categories.map((c) => [c.id, c.color]))
  const currentRef = useRef<HTMLButtonElement>(null)

  // 組很大時，讓目前這張保持在看得到的位置
  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
  }, [cursor])

  return (
    <div className={`glass ${styles.strip}`} role="group" aria-label="連拍">
      <ul>
        {members.map((i) => {
          const photo = photos[i]
          const color = colorOf.get(assignments[photo.id])
          return (
            <li key={photo.id}>
              <button
                ref={i === cursor ? currentRef : undefined}
                type="button"
                className={`${styles.item} ${i === cursor ? styles.current : ''}`}
                style={{ '--mark': color ?? 'transparent' } as CSSProperties}
                onClick={() => onPick(i)}
                aria-current={i === cursor}
                aria-label={`${photo.name}${color ? `：${categories.find((c) => c.id === assignments[photo.id])?.name}` : ''}`}
              >
                <Thumb thumbs={thumbs} id={photo.id} />
              </button>
            </li>
          )
        })}
      </ul>
      <button type="button" className={styles.close} onClick={onClose} aria-label="關閉連拍" title="Esc">×</button>
    </div>
  )
}

function Thumb({ thumbs, id }: { thumbs: ThumbnailCache | null; id: string }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    thumbs?.get(id).then((u) => alive && setUrl(u), () => {})
    return () => {
      alive = false
    }
  }, [thumbs, id])
  return url ? <img src={url} alt="" draggable={false} /> : <span className={styles.blank} />
}
