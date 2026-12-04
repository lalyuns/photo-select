// 完成畫面（Figma 13「完成・示範結果」）：告訴使用者照片去了哪裡。
import { Ambient } from '../components/Ambient'
import styles from '../components/review/Review.module.css'
import { Button } from '../components/ui/Button'
import { Icon } from '../components/ui/Icon'
import { usePhotoUrl } from '../hooks/usePhotoUrl'
import { useAppStore } from '../store/useAppStore'

export function DoneScreen() {
  const summary = useAppStore((s) => s.lastArchive)
  const source = useAppStore((s) => s.source)
  const photos = useAppStore((s) => s.photos)
  const goTo = useAppStore((s) => s.goTo)
  const categories = useAppStore((s) => s.categories)
  const backdrop = usePhotoUrl(source, photos[0]?.id, { quick: true })

  // 照分類設定的順序排，不是照複製完成的先後
  const order = categories.map((c) => c.folderName)
  const folders = Object.entries(summary?.byFolder ?? {}).sort(
    ([a], [b]) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99),
  )
  const title = summary?.stopped ? '已停止' : '完成'

  return (
    <Ambient photo={backdrop.url}>
      <main className={styles.donePage}>
        <section className={`glass-panel ${styles.done}`} aria-labelledby="done-title">
          <h1 id="done-title">{title}</h1>
          {summary ? (
            <>
              <p className={styles.doneLead}>
                {summary.simulated ? '示範模式：' : ''}
                {summary.copied > 0 || summary.moved === 0 ? `${summary.copied} 張 → 「${summary.targetName}」` : `已同步「${summary.targetName}」`}
              </p>
              {(summary.moved > 0 || summary.unchanged > 0) && (
                <p className={styles.muted}>
                  {[summary.moved > 0 && `搬到新分類 ${summary.moved}`, summary.unchanged > 0 && `不用動 ${summary.unchanged}`].filter(Boolean).join(' · ')}
                </p>
              )}
              {folders.length > 0 && (
                <ul className={styles.folderList}>
                  {folders.map(([name, n]) => <li key={name}><span><Icon name="folder" size={16} /> {name}</span><b>{n} 張</b></li>)}
                </ul>
              )}
              <p className={styles.muted}>
                {summary.simulated ? '沒有真的寫入（需要 Chrome 或 Edge）' : '原檔不動'}
                {summary.skipped > 0 && ` · ${summary.skipped} 張未分類`}
                {summary.failed.length > 0 && ` · ${summary.failed.length} 張失敗`}
              </p>
            </>
          ) : (
            <p className={styles.muted}>還沒有歸檔</p>
          )}
          <div className={styles.doneActions}>
            <Button onClick={() => goTo('review')}>修改分類</Button>
            <Button variant="primary" onClick={() => goTo('start')}>再整理一組</Button>
          </div>
        </section>
      </main>
    </Ambient>
  )
}
