// 畫面 D：檢查結果（Figma 11、12、修改分類｜照片、確認｜歸檔方式）
// 最後看一眼每張照片分到哪裡，可以點照片改分類，確認後歸檔。
import { useEffect, useMemo, useState } from 'react'
import { Ambient } from '../components/Ambient'
import { PhotoGrid } from '../components/review/PhotoGrid'
import { ReassignDialog } from '../components/review/ReassignDialog'
import styles from '../components/review/Review.module.css'
import { Button } from '../components/ui/Button'
import { Dialog } from '../components/ui/Dialog'
import { useArchiveFlow } from '../hooks/useArchiveFlow'
import { usePhotoUrl } from '../hooks/usePhotoUrl'
import { lastTargetName, planArchive } from '../sources/archive'
import { createThumbnailCache } from '../sources/thumbnails'
import { statusOf, useAppStore } from '../store/useAppStore'
import type { PhotoEntry } from '../types/source'

const UNSORTED = '__unsorted__'

export function ReviewScreen() {
  const source = useAppStore((s) => s.source)
  const photos = useAppStore((s) => s.photos)
  const categories = useAppStore((s) => s.categories)
  const assignments = useAppStore((s) => s.assignments)
  const archived = useAppStore((s) => s.archived)
  const { reassign, goTo, setSortMode, assignAllUnsorted } = useAppStore.getState()

  const thumbs = useMemo(() => (source ? createThumbnailCache(source) : null), [source])
  useEffect(() => () => thumbs?.dispose(), [thumbs])
  const backdrop = usePhotoUrl(source, photos[0]?.id)

  const [filter, setFilter] = useState<string | null>(null)
  const [editing, setEditing] = useState<PhotoEntry | null>(null)
  const archive = useArchiveFlow()

  // 每個分類有幾張
  const counts = new Map<string, number>()
  for (const p of photos) {
    const key = assignments[p.id] ?? UNSORTED
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const unsorted = counts.get(UNSORTED) ?? 0
  const assigned = photos.length - unsorted
  const shown = filter === null ? photos : photos.filter((p) => (assignments[p.id] ?? UNSORTED) === filter)
  const deleteFolder = categories.find((c) => c.id === 'delete')?.folderName
  const maybe = categories.find((c) => c.id === 'maybe')
  const changed = photos.filter((p) => statusOf(p.id, assignments, archived, categories) === 'changed').length

  // 再次歸檔：假設存到上次的位置，會做哪些事
  const lastTarget = lastTargetName(archived)
  const preview = planArchive(photos, assignments, categories, archived, lastTarget)

  /** 計畫三：逐張處理還沒分類的照片（整理畫面只停在未分類的） */
  function sortUnsorted() {
    setSortMode('unsorted')
    goTo('sort')
  }

  return (
    <Ambient photo={backdrop.url}>
      <main className={styles.page}>
        <section className={`glass-panel ${styles.panel}`} aria-labelledby="review-title">
          <header className={styles.header}>
            <div>
              <h1 id="review-title">最後看一眼，再歸檔。</h1>
              <p>{photos.length} 張照片 · 點照片改分類{Object.keys(archived).length > 0 && ` · ${Object.keys(archived).length} 張已歸檔`}</p>
            </div>
            <Button size="lg" className={styles.wideButton} onClick={() => goTo('sort')}>繼續整理</Button>
          </header>

          {/* 依分類篩選（Figma 沒有；照片多的時候才找得到想看的） */}
          <nav className={styles.filters} aria-label="依分類篩選">
            <button type="button" aria-pressed={filter === null} onClick={() => setFilter(null)}>
              全部 <b>{photos.length}</b>
            </button>
            {categories.map((c) => (
              <button key={c.id} type="button" aria-pressed={filter === c.id} onClick={() => setFilter(c.id)}>
                <i style={{ background: c.color }} />
                {c.name} <b>{counts.get(c.id) ?? 0}</b>
              </button>
            ))}
            {unsorted > 0 && (
              <button type="button" aria-pressed={filter === UNSORTED} onClick={() => setFilter(UNSORTED)}>
                <i className={styles.hollow} />
                未分類 <b>{unsorted}</b>
              </button>
            )}
          </nav>

          {/* 計畫三：還沒分類的照片，可以逐張處理或先挑出來看 */}
          {unsorted > 0 && (
            <div className={styles.notice} role="status">
              <span>還有 <b>{unsorted}</b> 張沒分類，歸檔時不會複製。</span>
              <Button size="sm" variant="primary" onClick={sortUnsorted}>逐張處理</Button>
              {filter !== UNSORTED && <Button size="sm" onClick={() => setFilter(UNSORTED)}>只看這些</Button>}
            </div>
          )}

          {shown.length > 0 ? (
            <PhotoGrid
              photos={shown}
              assignments={assignments}
              categories={categories}
              thumbs={thumbs}
              statusOf={(id) => statusOf(id, assignments, archived, categories)}
              onOpen={setEditing}
            />
          ) : (
            <p className={styles.empty}>這個分類目前沒有照片。</p>
          )}

          <footer className={styles.footer}>
            <p>
              原始照片保留{deleteFolder ? `；「刪除」先歸入「${deleteFolder}」資料夾` : ''}。
              {changed > 0 && <strong>　{changed} 張改了分類，歸檔時會把複本搬到新的分類資料夾。</strong>}
            </p>
            <Button variant="primary" className={styles.wideButton} onClick={archive.open} disabled={assigned === 0}>
              {Object.keys(archived).length > 0 ? '同步歸檔' : '確認歸檔'}
            </Button>
          </footer>
        </section>
      </main>

      <ReassignDialog
        photo={editing}
        source={source}
        categories={categories}
        currentId={editing ? assignments[editing.id] : undefined}
        onPick={(id) => {
          if (editing) reassign(editing.id, id)
          setEditing(null)
        }}
        onClose={() => setEditing(null)}
      />

      {/* Figma「確認｜歸檔方式」；再次歸檔時列出會新增、搬移、跳過幾張 */}
      <Dialog
        open={archive.phase === 'confirm'}
        title={lastTarget ? '同步歸檔' : '確認歸檔'}
        onClose={archive.close}
        actions={
          unsorted > 0 && maybe ? (
            <>
              <Button variant="primary" onClick={() => { assignAllUnsorted(maybe.id); void archive.chooseTarget() }}>
                未分類的歸入「{maybe.name}」，選擇位置
              </Button>
              <Button onClick={archive.chooseTarget}>只歸檔已分類的</Button>
              <Button variant="ghost" onClick={archive.close}>返回檢查</Button>
            </>
          ) : (
            <>
              <Button variant="primary" onClick={archive.chooseTarget}>確認，選擇儲存位置</Button>
              <Button onClick={archive.close}>返回檢查</Button>
            </>
          )
        }
      >
        {lastTarget ? (
          <>
            <p>上次歸檔到「{lastTarget}」。再選一次「{lastTarget}」的話：</p>
            <ul className={styles.planList}>
              <li><span>新複製</span><b>{preview.fresh} 張</b></li>
              <li><span>改了分類，從舊分類資料夾搬到新的</span><b>{preview.moves} 張</b></li>
              <li><span>已經在正確資料夾，跳過</span><b>{preview.unchanged.length} 張</b></li>
            </ul>
            <p className={styles.muted}>只搬我們放的複本，原始照片不動。選別的位置則全部重新複製一份。</p>
          </>
        ) : (
          <p>依分類複製 {assigned} 張到資料夾，原始照片保留。</p>
        )}
        {deleteFolder && <p>「刪除」先歸入「{deleteFolder}」資料夾，確認後再自己刪掉。</p>}
        {unsorted > 0 && (
          <p className={styles.muted}>
            還有 {unsorted} 張沒分類{maybe ? `：可以一起歸入「${maybe.name}」，或先不複製。` : '，不會複製。'}
          </p>
        )}
      </Dialog>

      <Dialog
        open={archive.phase === 'inside'}
        title="要存在照片資料夾裡面嗎？"
        onClose={archive.close}
        actions={
          <>
            <Button variant="primary" onClick={archive.chooseTarget}>換一個位置</Button>
            <Button onClick={archive.proceedInside}>仍要存在這裡</Button>
          </>
        }
      >
        <p>你選的位置在原本的照片資料夾裡面。下次整理這個資料夾時，會連複本一起讀進來。</p>
      </Dialog>

      <Dialog
        open={archive.phase === 'running'}
        title="歸檔中…"
        onClose={() => {}}
        actions={<Button onClick={archive.stop}>停止</Button>}
      >
        <progress className={styles.progress} max={archive.progress.total || 1} value={archive.progress.done} />
        <p className={styles.muted}>
          {archive.progress.done} / {archive.progress.total}
          {archive.progress.current && `　${archive.progress.current}`}
        </p>
      </Dialog>

      <Dialog
        open={archive.phase === 'failed'}
        title={`有 ${archive.summary?.failed.length ?? 0} 張沒有複製成功`}
        onClose={() => goTo('done')}
        actions={
          <>
            <Button variant="primary" onClick={archive.retryFailed}>重試這幾張</Button>
            <Button onClick={() => goTo('done')}>先看結果</Button>
          </>
        }
      >
        <ul className={styles.failures}>
          {archive.summary?.failed.slice(0, 8).map((f) => <li key={f.name}><b>{f.name}</b>：{f.reason}</li>)}
          {(archive.summary?.failed.length ?? 0) > 8 && <li>…還有 {(archive.summary?.failed.length ?? 0) - 8} 張</li>}
        </ul>
      </Dialog>

      <Dialog
        open={archive.phase === 'error'}
        title="沒辦法存到這裡"
        onClose={archive.close}
        actions={<Button variant="primary" onClick={archive.close}>返回檢查</Button>}
      >
        <p>{archive.error}</p>
      </Dialog>
    </Ambient>
  )
}
