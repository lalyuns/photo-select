// 畫面 C：連續整理（Figma 04～10、放大｜照片）
// 看一張、按一個鍵，照片就分好並跳到下一張。
// 計畫一：分類後畫面邊框閃一下、中間出現「→ 分類」、播放短音。
// 計畫二：照片多時分批，每批完成給一個小結。
// 計畫三：從檢查畫面「逐張處理」進來時，只停在還沒分類的照片。
// 計畫五：連拍同一組時顯示「連拍 2／5」，Shift＋分類鍵整組一起分。
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Ambient } from '../components/Ambient'
import { HelpDialog } from '../components/HelpDialog'
import { BottomBar } from '../components/sort/BottomBar'
import { ProgressLine } from '../components/sort/ProgressLine'
import { Button } from '../components/ui/Button'
import { Dialog } from '../components/ui/Dialog'
import { Icon } from '../components/ui/Icon'
import { Keycap } from '../components/ui/Keycap'
import { resolveKey } from '../config/keys'
import { playAssign, playBatchDone, playUndo } from '../feedback/sound'
import { usePhotoWindow } from '../hooks/usePhotoWindow'
import { logEvent } from '../research/eventLog'
import { batchIndexOf, computeBatches, groupMembers, useAppStore } from '../store/useAppStore'
import styles from './SortScreen.module.css'

type Overlay = 'zoom' | 'help' | 'batch' | null

/** 分類後的畫面回饋；n 每次都不同，同一類連按也會重新播放動畫 */
interface Feedback {
  categoryId: string
  count: number
  n: number
}

/** 分批的起點（不分批時只有 [0]） */
function batchStarts() {
  const { photos, settings, groupOf, sortMode } = useAppStore.getState()
  if (sortMode === 'unsorted') return [0]
  return computeBatches(photos.length, settings.batchOn ? settings.batchSize : null, groupOf)
}

export function SortScreen() {
  const source = useAppStore((s) => s.source)
  const sourceLabel = useAppStore((s) => s.sourceLabel)
  const photos = useAppStore((s) => s.photos)
  const cursor = useAppStore((s) => s.cursor)
  const categories = useAppStore((s) => s.categories)
  const assignments = useAppStore((s) => s.assignments)
  const history = useAppStore((s) => s.history)
  const sortMode = useAppStore((s) => s.sortMode)
  const settings = useAppStore((s) => s.settings)
  const groupOf = useAppStore((s) => s.groupOf)
  const burst = useAppStore((s) => s.burst)
  // 動作函式不會變，直接從 store 拿
  const { next, prev, jumpTo, goTo, setSortMode, updateSettings } = useAppStore.getState()

  const current = photos[cursor]
  const { url, error, loading } = usePhotoWindow(source, photos, cursor)

  const [overlay, setOverlay] = useState<Overlay>(null)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  /** 剛完成的是第幾批 */
  const [batchDone, setBatchDone] = useState(0)
  const overlayRef = useRef<Overlay>(null)
  useEffect(() => {
    overlayRef.current = overlay
    if (overlay === 'zoom') logEvent('zoom')
  }, [overlay])
  // 照片檔案壞掉、瀏覽器解不開時
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null)

  /** 分類（鍵盤和點擊共用）：group = 整組連拍一起分 */
  function doAssign(categoryId: string, group = false) {
    const before = useAppStore.getState()
    const members = group ? groupMembers(before.groupOf, before.cursor).length : 1
    if (members > 1) before.assignGroup(categoryId)
    else before.assign(categoryId)
    const after = useAppStore.getState()

    setFeedback({ categoryId, count: members, n: performance.now() })
    const index = after.categories.findIndex((c) => c.id === categoryId)
    if (after.settings.soundOn) playAssign(index, categoryId === 'delete')

    // 計畫二：這一批剛好全部分完、而且已經跳到下一批 → 顯示小結
    const starts = batchStarts()
    if (starts.length > 1) {
      const b = batchIndexOf(starts, before.cursor)
      const end = starts[b + 1] ?? after.photos.length
      const complete = after.photos.slice(starts[b], end).every((p) => after.assignments[p.id])
      if (complete && after.cursor >= end) {
        setBatchDone(b)
        setOverlay('batch')
        logEvent('batch', { index: b, size: end - starts[b] })
        if (after.settings.soundOn) setTimeout(playBatchDone, 140)
      }
    }
  }

  function doUndo() {
    const { history, undo, settings } = useAppStore.getState()
    if (history.length === 0) return
    undo()
    setFeedback(null)
    if (settings.soundOn) playUndo()
  }
  // 鍵盤處理只註冊一次，用 ref 拿到最新的函式
  const assignRef = useRef(doAssign)
  const undoRef = useRef(doUndo)
  useEffect(() => {
    assignRef.current = doAssign
    undoRef.current = doUndo
  })

  // 鍵盤：按鍵 → resolveKey 翻成動作 → store。對話框開著時交給對話框自己處理
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (overlayRef.current) return
      const { categories, next, prev } = useAppStore.getState()
      const action = resolveKey(e, categories)
      if (!action) return
      e.preventDefault()
      switch (action.type) {
        case 'assign': assignRef.current(action.categoryId, action.group); break
        case 'undo': undoRef.current(); break
        case 'next': next(); break
        case 'prev': prev(); break
        case 'zoom': setOverlay('zoom'); break
        case 'help': setOverlay('help'); break
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  // 回饋動畫播完就收掉
  useEffect(() => {
    if (!feedback) return
    const timer = setTimeout(() => setFeedback(null), 700)
    return () => clearTimeout(timer)
  }, [feedback])

  const unsortedCount = photos.reduce((n, p) => n + (assignments[p.id] ? 0 : 1), 0)

  // 計畫三：未分類的都處理完了 → 回檢查畫面
  useEffect(() => {
    if (sortMode !== 'unsorted' || unsortedCount > 0) return
    const timer = setTimeout(() => goTo('review'), 700)
    return () => clearTimeout(timer)
  }, [sortMode, unsortedCount, goTo])

  // ---- 分批（計畫二） ----
  const starts = sortMode === 'unsorted' ? [0] : computeBatches(photos.length, settings.batchOn ? settings.batchSize : null, groupOf)
  const batch = batchIndexOf(starts, cursor)
  const batchStart = starts[batch]
  const batchEnd = starts[batch + 1] ?? photos.length
  const batched = starts.length > 1
  const batchPhotos = batched ? photos.slice(batchStart, batchEnd) : photos

  // ---- 連拍（計畫五） ----
  const members = groupMembers(groupOf, cursor)
  const inBurst = members.length > 1

  const nameOf = (id?: string) => categories.find((c) => c.id === id)?.name
  const last = history.at(-1)

  // 狀態提示（Figma「狀態提示」）
  const currentName = current ? nameOf(assignments[current.id]) : undefined
  let message = '按分類鍵，接著看下一張。'
  if (sortMode === 'unsorted' && unsortedCount === 0) message = '未分類的都處理好了，回到檢查畫面…'
  else if (photos.length > 0 && unsortedCount === 0) message = `目前：${currentName}・全部分好了，可以檢查結果。`
  else if (last?.group && last.cursor < cursor) message = `上一組（${last.group.length} 張）→ ${nameOf(last.next)}`
  else if (last && last.cursor === cursor - 1) message = `上一張 → ${nameOf(last.next)}`
  else if (currentName) message = `目前：${currentName}`

  // 這一批的小結
  const doneStart = starts[batchDone] ?? 0
  const doneEnd = starts[batchDone + 1] ?? photos.length
  const doneCounts = categories
    .map((c) => ({ c, n: photos.slice(doneStart, doneEnd).filter((p) => assignments[p.id] === c.id).length }))
    .filter((x) => x.n > 0)

  const fbCategory = feedback && categories.find((c) => c.id === feedback.categoryId)

  return (
    <Ambient photo={url}>
      <div className={styles.page}>
        <ProgressLine
          photos={batchPhotos}
          assignments={assignments}
          categories={categories}
          cursor={cursor - (batched ? batchStart : 0)}
          onJump={(i) => jumpTo(i + (batched ? batchStart : 0))}
        />

        {/* 工具列/左：返回 + 相冊名稱 + 第幾張（分批時：第幾批） */}
        <button type="button" className={`glass ${styles.back}`} onClick={() => goTo('start')} title="分類紀錄會自動保存">
          <Icon name="back" />
          <b>{sourceLabel}</b>
          {sortMode === 'unsorted' ? (
            <span>未分類剩 {unsortedCount} 張</span>
          ) : batched ? (
            <span>第 {batch + 1}／{starts.length} 批 · {cursor - batchStart + 1} / {batchEnd - batchStart}</span>
          ) : (
            <span>{cursor + 1} / {photos.length}</span>
          )}
        </button>

        {/* 連拍提示／分析進度 */}
        {inBurst ? (
          <p className={`glass ${styles.burst}`}>
            <Icon name="stack" size={15} />
            <b>連拍 {members.indexOf(cursor) + 1}／{members.length}</b>
            <span>⇧ Shift＋分類鍵：整組一起分</span>
          </p>
        ) : (
          burst && burst.total > 1 && (
            <p className={`glass ${styles.burst} ${styles.burstQuiet}`}>分析連拍中 {Math.round((burst.done / burst.total) * 100)}%</p>
          )
        )}

        {/* 工具列/右 */}
        <div className={`glass ${styles.tools}`}>
          <button type="button" className={styles.tool} onClick={doUndo} disabled={history.length === 0}>
            <Icon name="undo" />
            撤回
            <Keycap code="KeyZ" label="⌘Z" />
          </button>
          <button
            type="button"
            className={styles.tool}
            onClick={() => updateSettings({ soundOn: !settings.soundOn })}
            aria-pressed={settings.soundOn}
            aria-label={settings.soundOn ? '關閉提示音' : '開啟提示音'}
            title={settings.soundOn ? '關閉提示音' : '開啟提示音'}
          >
            <Icon name={settings.soundOn ? 'sound' : 'mute'} />
          </button>
          <button type="button" className={styles.tool} onClick={() => goTo('setup')}>
            <Icon name="sliders" />
            分類設定
          </button>
          <Button variant="primary" size="sm" onClick={() => goTo('review')}>檢查結果</Button>
          <button type="button" className={styles.helpLink} onClick={() => setOverlay('help')}>說明</button>
        </div>

        {/* 目前照片 */}
        <figure className={styles.stage}>
          {error || (url && url === brokenUrl) ? (
            <p className={styles.error}>這張讀不到：{error ?? '檔案可能已損壞'}。可以照樣分類，或按 → 跳過。</p>
          ) : (
            url && (
              <img
                className={`${styles.photo} ${loading ? styles.loading : ''}`}
                src={url}
                alt={current?.name}
                onDoubleClick={() => setOverlay('zoom')}
                onError={() => setBrokenUrl(url)}
              />
            )
          )}

          {/* 計畫一：分類後中間出現「→ 分類」 */}
          {feedback && fbCategory && (
            <span key={feedback.n} className={styles.toast} style={{ '--fb': fbCategory.color } as CSSProperties} aria-hidden="true">
              → {fbCategory.name}{feedback.count > 1 ? ` ×${feedback.count}` : ''}
            </span>
          )}
        </figure>

        {/* 計畫一：整個畫面的邊框閃一下分類色 */}
        {feedback && fbCategory && (
          <div key={feedback.n} className={styles.edge} style={{ '--fb': fbCategory.color } as CSSProperties} aria-hidden="true" />
        )}

        {/* 狀態提示 */}
        <p className={`glass ${styles.status}`} aria-live="polite">
          <b>{current?.name}</b>
          <span>{message}</span>
          {sortMode === 'unsorted' && unsortedCount > 0 && (
            <button type="button" className={styles.statusUndo} onClick={() => setSortMode('all')}>看全部</button>
          )}
          {history.length > 0 && (
            <button type="button" className={styles.statusUndo} onClick={doUndo}>撤回</button>
          )}
        </p>

        <BottomBar
          categories={categories}
          activeId={current ? assignments[current.id] : undefined}
          flashId={feedback?.categoryId ?? null}
          canPrev={cursor > 0}
          canNext={cursor < photos.length - 1}
          onAssign={(id) => doAssign(id)}
          onPrev={prev}
          onNext={next}
          onZoom={() => setOverlay('zoom')}
          onHelp={() => setOverlay('help')}
        />
      </div>

      {/* Figma「放大｜照片」：空白鍵或 Esc 關閉 */}
      <Dialog
        open={overlay === 'zoom'}
        label={`放大：${current?.name ?? ''}`}
        size="wide"
        onClose={() => setOverlay(null)}
        actions={<Button size="lg" onClick={() => setOverlay(null)}>關閉 · Esc</Button>}
      >
        {url && <img className={styles.zoomed} src={url} alt={current?.name} />}
      </Dialog>

      <HelpDialog open={overlay === 'help'} onClose={() => setOverlay(null)} />

      {/* 計畫二：一批完成 */}
      <Dialog
        open={overlay === 'batch'}
        title={`第 ${batchDone + 1} 批完成`}
        onClose={() => setOverlay(null)}
        actions={
          <>
            <Button variant="primary" onClick={() => setOverlay(null)}>
              下一批 <Keycap code="Enter" label="⏎" />
            </Button>
            <Button onClick={() => goTo('review')}>先檢查結果</Button>
          </>
        }
      >
        <ul className={styles.batchCounts}>
          {doneCounts.map(({ c, n }) => (
            <li key={c.id}><i style={{ background: c.color }} />{c.name}<b>{n}</b></li>
          ))}
        </ul>
        <p className={styles.batchMore}>
          {batchDone + 1 < starts.length
            ? `還有 ${starts.length - batchDone - 1} 批，共 ${unsortedCount} 張沒分類。休息一下也可以，紀錄會自動保存。`
            : '這是最後一批。'}
        </p>
      </Dialog>
    </Ambient>
  )
}
