// 總覽（Tab）：一次看很多張縮圖，點一下就跳到那張繼續分類。
// 左邊是批次清單（每批一條進度條），右邊是依批次分段的縮圖格子；上方可以只看未分類或某一類。
// 格子只畫看得到的那幾列，四千張也不會卡。
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createThumbnailCache, type ThumbnailCache } from '../../sources/thumbnails'
import type { Category } from '../../types/model'
import type { PhotoEntry, PhotoSource } from '../../types/source'
import { Icon } from '../ui/Icon'
import styles from './Overview.module.css'

/** 縮圖寬度（px）：小／中／大／特大 */
const OVERVIEW_SIZES = [120, 168, 220, 300]
const GAP = 8
const HEADER_H = 44
const OVERSCAN = 400 // 上下多畫一點，捲動時不會看到空白

type Filter = 'all' | 'unsorted' | string

interface Props {
  source: PhotoSource | null
  photos: PhotoEntry[]
  assignments: Record<string, string>
  categories: Category[]
  cursor: number
  bookmark: string | null
  groupOf: number[] | null
  /** 每批的起點；不分批時是 [0] */
  batchStarts: number[]
  size: number
  /** 縮圖大小 0～3 */
  onSize(size: number): void
  onJump(index: number): void
  onClose(): void
}

/** 格子裡的一列：批次標題，或一排縮圖 */
type Row =
  | { kind: 'header'; batch: number; top: number; height: number }
  | { kind: 'photos'; batch: number; items: number[]; top: number; height: number }

export function Overview(props: Props) {
  const { source, photos, assignments, categories, cursor, bookmark, groupOf, batchStarts, size, onSize, onJump, onClose } = props
  const scrollerRef = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ width: 0, height: 0 })
  const [scrollTop, setScrollTop] = useState(0)
  const [filter, setFilter] = useState<Filter>('all')
  // 鍵盤選取（在「篩選後」清單裡的位置）
  const [selected, setSelected] = useState(cursor)

  // 縮圖：JPEG 用檔案內嵌的小縮圖，幾千張捲動也跟得上
  const thumbs = useMemo<ThumbnailCache | null>(
    () => (source ? createThumbnailCache(source, { width: 320, max: 400, concurrency: 4, embedded: true, newestFirst: true }) : null),
    [source],
  )
  useEffect(() => () => thumbs?.dispose(), [thumbs])

  useEffect(() => {
    const el = scrollerRef.current
    if (!el) return
    // 寬度要扣掉左右內距，不然最右邊那排會被切掉
    const measure = () => {
      const style = getComputedStyle(el)
      const width = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
      setBox({ width, height: el.clientHeight })
    }
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])
  const batched = batchStarts.length > 1
  const batchOf = (i: number) => {
    let b = 0
    while (b + 1 < batchStarts.length && batchStarts[b + 1] <= i) b++
    return b
  }

  // 篩選後要顯示的照片（存原本的位置）
  const shown = useMemo(() => {
    const out: number[] = []
    for (let i = 0; i < photos.length; i++) {
      const c = assignments[photos[i].id]
      if (filter === 'all' || (filter === 'unsorted' ? !c : c === filter)) out.push(i)
    }
    return out
  }, [photos, assignments, filter])

  // 版面：每格寬 tileW、高 = 3:2
  const tileW = OVERVIEW_SIZES[size] ?? OVERVIEW_SIZES[1]
  const cols = Math.max(1, Math.floor((box.width + GAP) / (tileW + GAP)))
  const cellW = box.width > 0 ? (box.width - GAP * (cols - 1)) / cols : tileW
  const cellH = Math.round((cellW * 2) / 3)
  const rowH = cellH + GAP

  const rows = useMemo(() => {
    const out: Row[] = []
    let top = 0
    let k = 0
    while (k < shown.length) {
      const batch = batched ? batchOf(shown[k]) : 0
      if (batched) {
        out.push({ kind: 'header', batch, top, height: HEADER_H })
        top += HEADER_H
      }
      // 這一批裡的照片，一排 cols 張
      let row: number[] = []
      while (k < shown.length && (!batched || batchOf(shown[k]) === batch)) {
        row.push(shown[k++])
        if (row.length === cols) {
          out.push({ kind: 'photos', batch, items: row, top, height: rowH })
          top += rowH
          row = []
        }
      }
      if (row.length) {
        out.push({ kind: 'photos', batch, items: row, top, height: rowH })
        top += rowH
      }
      if (batched) top += 12 // 批和批之間多空一點
    }
    return { list: out, height: top }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, cols, rowH, batched, batchStarts])

  /** 某張照片在第幾列 */
  const rowOf = (index: number) => rows.list.find((r) => r.kind === 'photos' && r.items.includes(index))

  // 打開時捲到目前這張（放在畫面中間）
  const scrolledOnce = useRef(false)
  useLayoutEffect(() => {
    if (scrolledOnce.current || box.height === 0) return
    const row = rowOf(cursor)
    if (row && scrollerRef.current) scrollerRef.current.scrollTop = Math.max(0, row.top - box.height / 2 + rowH / 2)
    scrolledOnce.current = true
  })

  // 換篩選時，選取跳到第一張符合的
  useEffect(() => {
    if (!shown.includes(selected)) setSelected(shown[0] ?? -1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown])

  /** 讓某張出現在畫面裡 */
  function reveal(index: number) {
    const row = rowOf(index)
    const el = scrollerRef.current
    if (!row || !el) return
    if (row.top < el.scrollTop + 8) el.scrollTop = row.top - (batched ? HEADER_H : 8)
    else if (row.top + row.height > el.scrollTop + el.clientHeight) el.scrollTop = row.top + row.height - el.clientHeight + 8
  }

  // 鍵盤：方向鍵移動、Enter 跳過去、Tab／Esc 關閉
  const keyState = useRef({ shown, selected, cols })
  keyState.current = { shown, selected, cols }
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const { shown, selected, cols } = keyState.current
      if (e.code === 'Tab' || e.code === 'Escape') {
        e.preventDefault()
        onClose()
        return
      }
      if (e.code === 'Enter' && selected >= 0) {
        e.preventDefault()
        onJump(selected)
        return
      }
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.code]
      if (!step) return
      e.preventDefault()
      const pos = Math.max(0, shown.indexOf(selected))
      const next = shown[Math.min(shown.length - 1, Math.max(0, pos + step))]
      if (next !== undefined) {
        setSelected(next)
        reveal(next)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose, onJump, rows])

  // 各分類張數（篩選按鈕用）
  const counts = useMemo(() => {
    const m: Record<string, number> = {}
    for (const p of photos) {
      const c = assignments[p.id]
      if (c) m[c] = (m[c] ?? 0) + 1
    }
    return m
  }, [photos, assignments])
  const unsortedCount = photos.length - Object.values(counts).reduce((a, b) => a + b, 0)

  /** 批次標題：點一下跳到這批第一張還沒分的 */
  function jumpToBatch(b: number) {
    const start = batchStarts[b]
    const end = batchStarts[b + 1] ?? photos.length
    for (let i = start; i < end; i++) if (!assignments[photos[i].id]) return onJump(i)
    onJump(start)
  }
  /** 左邊批次清單：捲到那一批 */
  function scrollToBatch(b: number) {
    const header = rows.list.find((r) => r.batch === b)
    if (header && scrollerRef.current) scrollerRef.current.scrollTo({ top: header.top, behavior: 'smooth' })
  }

  const visible = rows.list.filter((r) => r.top + r.height >= scrollTop - OVERSCAN && r.top <= scrollTop + box.height + OVERSCAN)
  const currentBatch = batchOf(cursor)
  // 目前畫面最上面是哪一批（左邊清單標示用）
  const topBatch = rows.list.find((r) => r.top + r.height > scrollTop + 1)?.batch ?? 0

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-label="總覽">
      <header className={styles.bar}>
        <div className={styles.filters} role="tablist" aria-label="篩選">
          <Chip active={filter === 'all'} onClick={() => setFilter('all')} label="全部" count={photos.length} />
          {unsortedCount > 0 && <Chip active={filter === 'unsorted'} onClick={() => setFilter('unsorted')} label="未分類" count={unsortedCount} hollow />}
          {categories.map((c) =>
            counts[c.id] ? <Chip key={c.id} active={filter === c.id} onClick={() => setFilter(c.id)} label={c.name} count={counts[c.id]} color={c.color} /> : null,
          )}
        </div>
        <div className={styles.actions}>
          <button type="button" className={styles.iconBtn} onClick={() => onSize(Math.max(0, size - 1))} disabled={size === 0} aria-label="縮圖變小">−</button>
          <button type="button" className={styles.iconBtn} onClick={() => onSize(Math.min(OVERVIEW_SIZES.length - 1, size + 1))} disabled={size === OVERVIEW_SIZES.length - 1} aria-label="縮圖變大">＋</button>
          <button type="button" className={styles.iconBtn} onClick={onClose} aria-label="關閉" title="Tab／Esc">×</button>
        </div>
      </header>

      <div className={styles.body}>
        {batched && (
          <nav className={styles.batches} aria-label="批次">
            {batchStarts.map((start, b) => {
              const end = batchStarts[b + 1] ?? photos.length
              const done = photos.slice(start, end).filter((p) => assignments[p.id]).length
              return (
                <button
                  key={b}
                  type="button"
                  className={`${styles.batch} ${b === topBatch ? styles.batchTop : ''} ${b === currentBatch ? styles.batchCurrent : ''}`}
                  onClick={() => scrollToBatch(b)}
                  title={`第 ${b + 1} 批：${done} / ${end - start}`}
                >
                  <span>{b + 1}</span>
                  <i style={{ '--done': `${(done / (end - start)) * 100}%` } as CSSProperties} />
                </button>
              )
            })}
          </nav>
        )}

        <div ref={scrollerRef} className={styles.scroller} onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}>
          {shown.length === 0 && <p className={styles.empty}>沒有照片</p>}
          <div style={{ position: 'relative', height: rows.height }}>
            {box.width > 0 &&
              visible.map((row) =>
                row.kind === 'header' ? (
                  <button
                    key={`h${row.batch}`}
                    type="button"
                    className={styles.header}
                    style={{ top: row.top, height: row.height }}
                    onClick={() => jumpToBatch(row.batch)}
                  >
                    <b>第 {row.batch + 1} 批</b>
                    <BatchCount photos={photos} assignments={assignments} start={batchStarts[row.batch]} end={batchStarts[row.batch + 1] ?? photos.length} />
                  </button>
                ) : (
                  row.items.map((index, col) => {
                    const photo = photos[index]
                    const category = byId.get(assignments[photo.id])
                    const g = groupOf?.[index]
                    const inGroup = g !== undefined && (groupOf?.[index - 1] === g || groupOf?.[index + 1] === g)
                    const groupStart = inGroup && groupOf?.[index - 1] !== g
                    const groupEnd = inGroup && groupOf?.[index + 1] !== g
                    return (
                      <button
                        key={photo.id}
                        type="button"
                        className={[
                          styles.tile,
                          index === cursor && styles.current,
                          index === selected && styles.selected,
                          !category && styles.unsorted,
                        ].filter(Boolean).join(' ')}
                        style={{
                          left: col * (cellW + GAP),
                          top: row.top,
                          width: cellW,
                          height: cellH,
                          '--mark': category?.color ?? 'transparent',
                        } as CSSProperties}
                        onClick={() => onJump(index)}
                        onMouseEnter={() => setSelected(index)}
                        title={`${index + 1}. ${photo.name}${category ? `：${category.name}` : ''}`}
                        aria-label={`${photo.name}${category ? `：${category.name}` : '：未分類'}`}
                        aria-current={index === cursor}
                      >
                        <Thumb thumbs={thumbs} id={photo.id} />
                        {bookmark === photo.id && <span className={styles.bookmark}><Icon name="bookmarkOn" size={14} /></span>}
                        {inGroup && (
                          <span className={`${styles.group} ${groupStart ? styles.groupStart : ''} ${groupEnd ? styles.groupEnd : ''}`} aria-hidden="true" />
                        )}
                      </button>
                    )
                  })
                ),
              )}
          </div>
        </div>
      </div>
    </div>
  )
}

function Chip({ active, onClick, label, count, color, hollow }: { active: boolean; onClick(): void; label: string; count: number; color?: string; hollow?: boolean }) {
  return (
    <button type="button" role="tab" aria-selected={active} className={`${styles.chip} ${active ? styles.chipOn : ''}`} onClick={onClick}>
      {(color || hollow) && <i style={{ background: color ?? 'transparent', borderColor: hollow ? 'currentColor' : 'transparent' }} />}
      {label}
      <span>{count}</span>
    </button>
  )
}

function BatchCount({ photos, assignments, start, end }: { photos: PhotoEntry[]; assignments: Record<string, string>; start: number; end: number }) {
  let done = 0
  for (let i = start; i < end; i++) if (assignments[photos[i].id]) done++
  return <span className={done === end - start ? styles.headerDone : undefined}>{done} / {end - start}</span>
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
