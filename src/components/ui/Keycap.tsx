import { keyLabel } from '../../config/keys'
import styles from './Keycap.module.css'

interface Props {
  code: string
  label?: string
}

export function Keycap({ code, label }: Props) {
  return <kbd className={styles.keycap}>{label ?? keyLabel(code)}</kbd>
}
