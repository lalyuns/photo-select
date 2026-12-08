import { useEffect, useRef } from 'react'
import type { Category } from '../../types/model'
import type { PhotoEntry } from '../../types/source'
import styles from './ProgressLine.module.css'

interface Props {
  photos: PhotoEntry[]
  assignments: Record<string, string>
  categories: Category[]
  cursor: number
  bookmark?: number
  onJump(index: number): void
}

const CURRENT = '#26292B'
const PENDING = 'rgba(28, 28, 32, 0.22)'

const BOOKMARK = '#007AFF'

export function ProgressLine({ photos, assignments, categories, cursor, bookmark = -1, onJump }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const colorOf = new Map(categories.map((c) => [c.id, c.color]))

    function draw() {
      if (!canvas) return
      const dpr = window.devicePixelRatio || 1
      const width = canvas.clientWidth
      const height = canvas.clientHeight
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.scale(dpr, dpr)
      ctx.clearRect(0, 0, width, height)

      const n = photos.length
      if (n === 0) return
      const slot = width / n
      const gap = slot > 8 ? 2 : 0
      const thin = 3
      photos.forEach((photo, i) => {
        const color = colorOf.get(assignments[photo.id])
        const isCurrent = i === cursor
        ctx.fillStyle = color ?? (isCurrent ? CURRENT : PENDING)
        const x = i * slot
        const w = Math.max(slot - gap, 1)
        const h = isCurrent ? height : thin
        ctx.beginPath()
        ctx.roundRect(x, (height - h) / 2, w, h, Math.min(2, w / 2))
        ctx.fill()
      })
      if (bookmark >= 0 && bookmark < n) {
        const w = Math.max(Math.min(slot - gap, 6), 3)
        ctx.fillStyle = BOOKMARK
        ctx.beginPath()
        ctx.roundRect(bookmark * slot + (Math.max(slot - gap, 1) - w) / 2, 0, w, height, 1.5)
        ctx.fill()
      }
    }

    draw()
    const observer = new ResizeObserver(draw)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [photos, assignments, categories, cursor, bookmark])

  return (
    <div
      className={styles.hit}
      onClick={(e) => {
        const rect = canvasRef.current?.getBoundingClientRect()
        if (!rect || photos.length === 0) return
        const ratio = Math.min(Math.max((e.clientX - rect.left) / rect.width, 0), 0.9999)
        onJump(Math.floor(ratio * photos.length))
      }}
    >
      <canvas
        ref={canvasRef}
        className={styles.line}
        role="progressbar"
        aria-label="整理進度"
        aria-valuemin={1}
        aria-valuemax={photos.length}
        aria-valuenow={cursor + 1}
      />
    </div>
  )
}
