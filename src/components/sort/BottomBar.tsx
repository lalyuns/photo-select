import type { CSSProperties } from 'react'
import { glowOf } from '../../config/categoryColors'
import type { Category } from '../../types/model'
import { Keycap } from '../ui/Keycap'
import styles from './BottomBar.module.css'

interface Props {
  categories: Category[]
  activeId?: string
  flashId?: string | null
  canPrev: boolean
  canNext: boolean
  groupSize: number
  onAssign(categoryId: string, group: boolean): void
  onPrev(): void
  onNext(): void
  onZoom(): void
  onHelp(): void
}

export function BottomBar(props: Props) {
  const { categories, activeId, flashId, canPrev, canNext, groupSize } = props
  return (
    <div className={styles.bar}>
      <div className={`glass ${styles.tray}`} role="group" aria-label="分類">
        {categories.map((c) => (
          <button
            key={c.id}
            type="button"
            className={[styles.chip, c.id === activeId && styles.active, c.id === flashId && styles.flash]
              .filter(Boolean)
              .join(' ')}
            onClick={(e) => props.onAssign(c.id, e.shiftKey)}
            aria-pressed={c.id === activeId}
            style={{ '--chip-color': c.color } as CSSProperties}
          >
            <i className={styles.dot} style={{ background: c.color, boxShadow: `0 0 10px ${glowOf(c.color)}B3` }} />
            <Keycap code={c.key} />
            <span>{c.name}</span>
            {groupSize > 1 && <span className={styles.times}>×{groupSize}</span>}
          </button>
        ))}
      </div>

      <div className={`glass ${styles.nav}`}>
        <button type="button" className={styles.navItem} onClick={props.onPrev} disabled={!canPrev} aria-label="上一張">
          <Keycap code="ArrowLeft" />
        </button>
        <button type="button" className={styles.navItem} onClick={props.onNext} disabled={!canNext} aria-label="下一張">
          <Keycap code="ArrowRight" />
        </button>
        <button type="button" className={styles.navItem} onClick={props.onZoom}>
          <Keycap code="Space" />
          <span className={styles.navLabel}>放大</span>
        </button>
        <button type="button" className={styles.navItem} onClick={props.onHelp} aria-label="快捷鍵說明">
          <Keycap code="Slash" />
        </button>
      </div>
    </div>
  )
}
