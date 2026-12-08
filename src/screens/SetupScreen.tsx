import { useState, type CSSProperties } from 'react'
import { Ambient } from '../components/Ambient'
import { AddCategoryDialog } from '../components/setup/AddCategoryDialog'
import styles from '../components/setup/Setup.module.css'
import { Button } from '../components/ui/Button'
import { Dialog } from '../components/ui/Dialog'
import { Icon } from '../components/ui/Icon'
import { Keycap } from '../components/ui/Keycap'
import { glowOf, nextColor, pickColor } from '../config/categoryColors'
import { findConflict, isAssignable, keyLabel, reservedReason, suggestKey } from '../config/keys'
import { useKeyCapture } from '../hooks/useKeyCapture'
import { usePhotoUrl } from '../hooks/usePhotoUrl'
import { folderNameError, formatUnsupported } from '../sources/fileNames'
import { BATCH_SIZES, BATCH_THRESHOLD, DEFAULT_CATEGORIES, computeBatches, useAppStore } from '../store/useAppStore'
import type { Category } from '../types/model'

const MAX_CATEGORIES = 10

interface Row extends Category {
  folderTouched: boolean
}

const toRows = (list: Category[]): Row[] => list.map((c) => ({ ...c, folderTouched: c.folderName !== c.name }))

interface Conflict {
  rowId: string
  code: string
  other: Category
  suggestion?: string
}

export function SetupScreen() {
  const saved = useAppStore((s) => s.categories)
  const photos = useAppStore((s) => s.photos)
  const source = useAppStore((s) => s.source)
  const sourceLabel = useAppStore((s) => s.sourceLabel)
  const unsupported = useAppStore((s) => s.unsupported)
  const assignments = useAppStore((s) => s.assignments)
  const prevScreen = useAppStore((s) => s.prevScreen)
  const settings = useAppStore((s) => s.settings)
  const groupOf = useAppStore((s) => s.groupOf)
  const { goTo, setCategories, updateSettings } = useAppStore.getState()
  const batchCount = computeBatches(photos.length, settings.batchSize, groupOf).length

  const midSort = prevScreen === 'sort'
  const backdrop = usePhotoUrl(source, photos[0]?.id, { quick: true })

  const [rows, setRows] = useState<Row[]>(() => toRows(saved))
  const [capturingId, setCapturingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [conflict, setConflict] = useState<Conflict | null>(null)
  const [confirmRemoval, setConfirmRemoval] = useState<string | null>(null)

  const update = (id: string, patch: Partial<Row>) =>
    setRows((list) => list.map((r) => (r.id === id ? { ...r, ...patch } : r)))

  function applyKey(row: Row, code: string) {
    setCapturingId(null)
    setError(null)
    if (code === row.key) return
    if (!isAssignable(code)) return setError(reservedReason(code))
    const other = findConflict(rows, code, row.id)
    if (other) setConflict({ rowId: row.id, code, other, suggestion: suggestKey(rows, row.id) })
    else update(row.id, { key: code })
  }

  function addCategory(name: string, key: string) {
    const id = `c${Date.now().toString(36)}`
    const color = pickColor(rows.map((r) => r.color))
    setRows((list) => [...list, { id, name, key, color, folderName: name, folderTouched: false }])
    setAdding(false)
  }

  const problems: string[] = []
  rows.forEach((r, i) => {
    if (!r.name.trim()) problems.push(`第 ${i + 1} 列的分類名稱是空的`)
    const folderError = folderNameError(r.folderName)
    if (folderError) problems.push(`「${r.name || `第 ${i + 1} 列`}」：${folderError}`)
  })
  const folders = rows.map((r) => r.folderName.trim().toLowerCase())
  const dupFolder = folders.find((f, i) => f && folders.indexOf(f) !== i)
  if (dupFolder) problems.push(`有兩個分類都存到「${dupFolder}」資料夾`)

  const counts = new Map<string, number>()
  for (const id of Object.values(assignments)) counts.set(id, (counts.get(id) ?? 0) + 1)
  const removedWithPhotos = saved.filter((c) => !rows.some((r) => r.id === c.id) && counts.get(c.id))

  function save(force = false) {
    if (problems.length) return
    if (!force && removedWithPhotos.length) {
      const total = removedWithPhotos.reduce((n, c) => n + (counts.get(c.id) ?? 0), 0)
      setConfirmRemoval(
        `移除「${removedWithPhotos.map((c) => c.name).join('」「')}」之後，已分進去的 ${total} 張會變回未分類，撤回紀錄也會清空。`,
      )
      return
    }
    setCategories(rows.map((r) => ({
      id: r.id, name: r.name.trim(), key: r.key, color: r.color, folderName: r.folderName.trim(),
    })))
    goTo('sort')
  }

  const skipped = formatUnsupported(unsupported)
  const capturing = rows.find((r) => r.id === capturingId)
  useKeyCapture(capturing !== undefined, (code) => capturing && applyKey(capturing, code), () => setCapturingId(null))

  return (
    <Ambient photo={backdrop.url}>
      <main className={styles.page}>
        <section className={`glass-panel ${styles.panel}`} aria-labelledby="setup-title">
          <header className={styles.header}>
            <h1 id="setup-title">分類與快捷鍵</h1>
            {!midSort && sourceLabel && (
              <p className={styles.source}>
                {sourceLabel} · {photos.length} 張{skipped && `（略過 ${skipped}）`}
              </p>
            )}
            <p className={styles.error} aria-live="polite">{error}</p>
          </header>

          <div className={styles.table} role="table" aria-label="分類設定">
            <div className={`${styles.row} ${styles.head}`} role="row">
              <span role="columnheader" aria-label="顏色" />
              <span role="columnheader">分類名稱</span>
              <span role="columnheader">快捷鍵</span>
              <span role="columnheader">存到資料夾</span>
              <span role="columnheader" aria-label="移除" />
            </div>

            {rows.map((row) => (
              <div key={row.id} className={styles.row} role="row">
                <button
                  type="button"
                  className={styles.dot}
                  style={{ background: row.color, boxShadow: `0 0 8px ${glowOf(row.color)}66` } as CSSProperties}
                  onClick={() => update(row.id, { color: nextColor(row.color) })}
                  aria-label={`換「${row.name}」的顏色`}
                  title="換顏色"
                />
                <input
                  className={styles.field}
                  value={row.name}
                  maxLength={20}
                  onChange={(e) => update(row.id, row.folderTouched ? { name: e.target.value } : { name: e.target.value, folderName: e.target.value })}
                  aria-label="分類名稱"
                />
                <button
                  type="button"
                  className={`${styles.field} ${styles.keyField} ${capturingId === row.id ? styles.capturing : ''}`}
                  onClick={() => setCapturingId(capturingId === row.id ? null : row.id)}
                  onBlur={() => capturingId === row.id && setCapturingId(null)}
                  aria-label={capturingId === row.id ? '請按下新的快捷鍵，Esc 取消' : '更改快捷鍵'}
                >
                  <span className={styles.keyHint}>{capturingId === row.id ? '按下新按鍵…' : '更改'}</span>
                  <Keycap code={row.key} />
                </button>
                <label className={`${styles.field} ${styles.folder}`}>
                  <Icon name="folder" size={16} />
                  <input
                    value={row.folderName}
                    maxLength={100}
                    onChange={(e) => update(row.id, { folderName: e.target.value, folderTouched: true })}
                    aria-label="資料夾名稱"
                  />
                </label>
                <button
                  type="button"
                  className={styles.remove}
                  onClick={() => setRows((list) => list.filter((r) => r.id !== row.id))}
                  disabled={rows.length <= 1}
                  aria-label={`移除「${row.name}」`}
                  title={rows.length <= 1 ? '至少要留一個分類' : '移除'}
                >
                  ×
                </button>
              </div>
            ))}

            <button
              type="button"
              className={styles.add}
              onClick={() => setAdding(true)}
              disabled={rows.length >= MAX_CATEGORIES}
            >
              <span aria-hidden="true">＋</span> 新增分類
            </button>
          </div>

          {problems.length > 0 && (
            <ul className={styles.problems} role="alert">
              {problems.map((p) => <li key={p}>{p}</li>)}
            </ul>
          )}

          <fieldset className={styles.options}>
            <legend>整理方式</legend>
            {photos.length > BATCH_THRESHOLD && (
              <label>
                <input type="checkbox" checked={settings.batchOn} onChange={(e) => updateSettings({ batchOn: e.target.checked })} />
                <span>
                  分批，每批
                  <select
                    value={settings.batchSize}
                    disabled={!settings.batchOn}
                    onChange={(e) => updateSettings({ batchSize: Number(e.target.value) })}
                    aria-label="每批張數"
                  >
                    {BATCH_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                  張
                  <small>分成 {batchCount} 批</small>
                </span>
              </label>
            )}
            <label>
              <input type="checkbox" checked={settings.burstGrouping} onChange={(e) => updateSettings({ burstGrouping: e.target.checked })} />
              <span>
                自動識別連拍
                <small>按 ⇧ Shift 比較整組</small>
              </span>
            </label>
            <label>
              <input type="checkbox" checked={settings.soundOn} onChange={(e) => updateSettings({ soundOn: e.target.checked })} />
              <span>播放提示音</span>
            </label>
          </fieldset>

          <p className={styles.rules}>← → 切換 · Z 撤回 · 空白鍵放大</p>

          <footer className={styles.footer}>
            <button type="button" className={styles.reset} onClick={() => setRows(toRows(DEFAULT_CATEGORIES))}>恢復預設</button>
            <span className={styles.actions}>
              <Button size="md" onClick={() => goTo(midSort ? 'sort' : 'start')}>{midSort ? '取消' : '返回'}</Button>
              <Button variant="primary" onClick={() => save()} disabled={problems.length > 0}>
                {midSort ? '儲存並繼續' : '開始整理'}
              </Button>
            </span>
          </footer>
        </section>
      </main>

      {adding && <AddCategoryDialog categories={rows} onAdd={addCategory} onClose={() => setAdding(false)} />}

      <Dialog
        open={conflict !== null}
        title={conflict ? `${keyLabel(conflict.code)} 已分給「${conflict.other.name}」` : ''}
        onClose={() => setConflict(null)}
        actions={
          <>
            {conflict?.suggestion && (
              <Button
                variant="primary"
                onClick={() => {
                  update(conflict.rowId, { key: conflict.suggestion! })
                  setConflict(null)
                }}
              >
                改用 {keyLabel(conflict.suggestion)}
              </Button>
            )}
            <Button onClick={() => setConflict(null)}>返回設定</Button>
          </>
        }
      >
        <p>{conflict?.suggestion ? `換成未使用的 ${keyLabel(conflict.suggestion)}。` : '請先換掉另一個分類的按鍵。'}</p>
      </Dialog>

      <Dialog
        open={confirmRemoval !== null}
        title="移除有照片的分類？"
        onClose={() => setConfirmRemoval(null)}
        actions={
          <>
            <Button variant="primary" onClick={() => { setConfirmRemoval(null); save(true) }}>仍要儲存</Button>
            <Button onClick={() => setConfirmRemoval(null)}>返回設定</Button>
          </>
        }
      >
        <p>{confirmRemoval}</p>
      </Dialog>
    </Ambient>
  )
}
