import type { ReactNode } from 'react'
import styles from './Ambient.module.css'

interface Props {
  photo?: string | null
  children: ReactNode
}

export function Ambient({ photo, children }: Props) {
  return (
    <div className={styles.root}>
      {photo && <div className={styles.photo} style={{ backgroundImage: `url("${photo}")` }} />}
      <div className={styles.veil} />
      <div className={styles.content}>{children}</div>
    </div>
  )
}
