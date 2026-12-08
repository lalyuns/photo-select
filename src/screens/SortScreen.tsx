// 畫面 C：連續整理（Figma 04～10、放大｜照片）
// 看一張、按一個鍵，照片就分好並跳到下一張。
// 計畫一：分類後畫面邊框閃一下、中間出現「→ 分類」、播放短音。
// 計畫二：照片多時分批，每批完成給一個小結。
// 計畫三：從檢查畫面「逐張處理」進來時，只停在還沒分類的照片。
// 計畫五：連拍同一組時顯示「2／5」。單按 Shift 打開整組小圖，一張張比較、分到不同類；Shift＋分類鍵整組一起分。
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Ambient } from '../components/Ambient'
import { HelpDialog } from '../components/HelpDialog'
import { BottomBar } from '../components/sort/BottomBar'
import { BurstStrip } from '../components/sort/BurstStrip'
import { Overview } from '../components/sort/Overview'
import { ProgressLine } from '../components/sort/ProgressLine'
import { Button } from '../components/ui/Button'
import { Dialog } from '../components/ui/Dialog'
import { Icon } from '../components/ui/Icon'
import { Keycap } from '../components/ui/Keycap'
import { resolveKey } from '../config/keys'
import { playAssign, playBatchDone, playUndo } from '../feedback/sound'
import { useFullscreen } from '../hooks/useFullscreen'
import { usePhotoWindow } from '../hooks/usePhotoWindow'
import { logEvent } from '../research/eventLog'
import { createThumbnailCache } from '../sources/thumbnails'
import { batchIndexOf, computeBatches, groupMembers, useAppStore } from '../store/useAppStore'
import styles from './SortScreen.module.css'

type Overlay = 'zoom' | 'help' | 'batch' | 'overview' | null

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

/** 跳到某組連拍之後的下一張（「只看未分類」時跳到下一張未分類的） */
function jumpPast(end: number) {
  const { photos, assignments, sortMode, jumpTo } = useAppStore.getState()
  if (sortMode === 'unsorted') {
    const order = [...photos.keys()].slice(end + 1).concat([...photos.keys()].slice(0, end + 1))
    const target = order.find((i) => !assignments[photos[i].id])
    if (target !== undefined) jumpTo(target)
    return
  }
  jumpTo(Math.min(end + 1, photos.length - 1))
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
  const bookmark = useAppStore((s) => s.bookmark)
  // 動作函式不會變，直接從 store 拿
  const { jumpTo, goTo, setSortMode, updateSettings } = useAppStore.getState()

  const current = photos[cursor]
  const { url, error, loading } = usePhotoWindow(source, photos, cursor)

  const [overlay, setOverlay] = useState<Overlay>(null)
  const fullscreen = useFullscreen()
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  /** 剛完成的是第幾批 */
  const [batchDone, setBatchDone] = useState(0)
  const overlayRef = useRef<Overlay>(null)
  useEffect(() => {
    overlayRef.current = overlay
    if (overlay === 'zoom') logEvent('zoom')
  }, [overlay])
  // 書籤提示（「已加書籤」），n 讓同一句連按也會重播動畫
  const [notice, setNotice] = useState<{ text: string; n: number } | null>(null)
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 900)
    return () => clearTimeout(timer)
  }, [notice])
  function doBookmark() {
    const on = useAppStore.getState().toggleBookmark()
    setNotice({ text: on ? '已加書籤' : '已取消書籤', n: performance.now() })
  }

  // 照片檔案壞掉、瀏覽器解不開時
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null)

  // 連拍比較（計畫五）：打開時記住是哪一組；游標離開這組就自動收起
  const [burstGroup, setBurstGroup] = useState<number | null>(null)
  const burstRef = useRef<number | null>(null)
  useEffect(() => {
    burstRef.current = burstGroup
  }, [burstGroup])
  const burstOpen = burstGroup !== null && groupOf?.[cursor] === burstGroup
  // 連拍小圖用的縮圖（比檢查畫面小）
  const thumbs = useMemo(() => (source ? createThumbnailCache(source, { width: 240, max: 60 }) : null), [source])
  useEffect(() => () => thumbs?.dispose(), [thumbs])

  /** 打開／收起連拍比較 */
  function toggleBurst() {
    const { groupOf, cursor } = useAppStore.getState()
    if (burstRef.current !== null) {
      setBurstGroup(null)
      return
    }
    if (groupMembers(groupOf, cursor).length < 2 || !groupOf) return
    setBurstGroup(groupOf[cursor])
    logEvent('burst_open', { size: groupMembers(groupOf, cursor).length })
  }

  /** 分類（鍵盤和點擊共用）：group = 整組連拍一起分 */
  function doAssign(categoryId: string, group = false) {
    const before = useAppStore.getState()
    const groupIdx = groupMembers(before.groupOf, before.cursor)
    const members = group ? groupIdx.length : 1
    const comparing = burstRef.current !== null && groupIdx.length > 1
    if (members > 1) before.assignGroup(categoryId)
    else before.assign(categoryId)

    if (comparing) {
      // 比較中：分完這張，跳到同組下一張還沒分的；整組都分好就收起、跳到這組之後
      const st = useAppStore.getState()
      const pos = groupIdx.indexOf(before.cursor)
      const rest = [...groupIdx.slice(pos + 1), ...groupIdx.slice(0, pos)]
      const nextInGroup = members > 1 ? undefined : rest.find((i) => !st.assignments[st.photos[i].id])
      if (nextInGroup !== undefined) st.jumpTo(nextInGroup)
      else {
        setBurstGroup(null)
        jumpPast(groupIdx[groupIdx.length - 1])
      }
    }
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
  const toggleBurstRef = useRef(toggleBurst)
  const bookmarkRef = useRef(doBookmark)
  const fullscreenRef = useRef(fullscreen.toggle)
  useEffect(() => {
    bookmarkRef.current = doBookmark
    fullscreenRef.current = fullscreen.toggle
    assignRef.current = doAssign
    undoRef.current = doUndo
    toggleBurstRef.current = toggleBurst
  })

  // 鍵盤：按鍵 → resolveKey 翻成動作 → store。對話框開著時交給對話框自己處理
  useEffect(() => {
    // 「單按 Shift」：Shift 放開前沒有按其他鍵，才算（Shift＋分類鍵是整組分）
    let shiftAlone = false
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Shift') {
        if (!e.repeat) shiftAlone = true
        return
      }
      shiftAlone = false
      // 放大檢視時照樣可以分類、切換；其他對話框開著時交給對話框
      const zoomed = overlayRef.current === 'zoom'
      if (overlayRef.current && !zoomed) return
      const action = resolveKey(e, useAppStore.getState().categories)
      if (!action) return
      e.preventDefault()
      if (zoomed && (action.type === 'zoom' || action.type === 'close')) {
        setOverlay(null)
        return
      }
      switch (action.type) {
        case 'assign': assignRef.current(action.categoryId, action.group); break
        case 'undo': undoRef.current(); break
        case 'next': step(1); break
        case 'prev': step(-1); break
        case 'zoom': setOverlay('zoom'); break
        case 'help': setOverlay('help'); break
        case 'overview': setOverlay('overview'); break
        case 'close': setBurstGroup(null); break
        case 'bookmark': bookmarkRef.current(); break
        case 'fullscreen': fullscreenRef.current(); break
      }
    }
    function onKeyUp(e: KeyboardEvent) {
      if (e.key !== 'Shift') return
      if (shiftAlone && !overlayRef.current) toggleBurstRef.current()
      shiftAlone = false
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [])

  /** ← →：比較連拍時只在這組裡移動 */
  function step(delta: 1 | -1) {
    const { groupOf, cursor, next, prev, jumpTo } = useAppStore.getState()
    if (burstRef.current !== null) {
      const m = groupMembers(groupOf, cursor)
      const pos = m.indexOf(cursor) + delta
      if (pos >= 0 && pos < m.length) jumpTo(m[pos])
      return
    }
    if (delta > 0) next()
    else prev()
  }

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

  // 狀態提示：只留檔名、目前分類（色點），全部分完時才多一句
  const currentCategory = current ? categories.find((c) => c.id === assignments[current.id]) : undefined
  const allDone = photos.length > 0 && unsortedCount === 0

  // 這一批的小結
  const doneStart = starts[batchDone] ?? 0
  const doneEnd = starts[batchDone + 1] ?? photos.length
  const doneCounts = categories
    .map((c) => ({ c, n: photos.slice(doneStart, doneEnd).filter((p) => assignments[p.id] === c.id).length }))
    .filter((x) => x.n > 0)

  const isBookmarked = !!current && bookmark === current.id
  const bookmarkIndex = bookmark ? photos.findIndex((p) => p.id === bookmark) : -1

  const fbCategory = feedback && categories.find((c) => c.id === feedback.categoryId)

  return (
    <Ambient photo={url}>
      <div className={styles.page}>
        <ProgressLine
          photos={batchPhotos}
          assignments={assignments}
          categories={categories}
          cursor={cursor - (batched ? batchStart : 0)}
          bookmark={bookmarkIndex >= 0 ? bookmarkIndex - (batched ? batchStart : 0) : -1}
          onJump={(i) => jumpTo(i + (batched ? batchStart : 0))}
        />

        {/* 工具列/左：‹ 回首頁；點名稱和位置打開總覽（Tab） */}
        <div className={`glass ${styles.back}`}>
          <button type="button" className={styles.home} onClick={() => goTo('start')} aria-label="回首頁" title="回首頁（紀錄會自動保存）">
            <Icon name="back" />
          </button>
          <button type="button" className={styles.where} onClick={() => setOverlay('overview')} title="總覽（Tab）">
            <b>{sourceLabel}</b>
            {sortMode === 'unsorted' ? (
              <span>未分類 {unsortedCount}</span>
            ) : batched ? (
              <span>{batch + 1}／{starts.length} 批 · {cursor - batchStart + 1} / {batchEnd - batchStart}</span>
            ) : (
              <span>{cursor + 1} / {photos.length}</span>
            )}
            <Icon name="grid" size={15} />
          </button>
        </div>

        {/* 連拍提示／分析進度 */}
        {/* 連拍：點一下或單按 Shift 打開整組比較 */}
        {inBurst ? (
          <button
            type="button"
            className={`glass ${styles.burst} ${burstOpen ? styles.burstOn : ''}`}
            onClick={toggleBurst}
            aria-pressed={burstOpen}
            title="Shift：比較整組 · Shift＋分類鍵：整組分類"
          >
            <Icon name="stack" size={15} />
            <b>{members.indexOf(cursor) + 1}／{members.length}</b>
            <Keycap code="ShiftLeft" label="⇧" />
          </button>
        ) : (
          burst && burst.total > 1 && (
            <p className={`glass ${styles.burst} ${styles.burstQuiet}`} title="分析連拍中">
              <Icon name="stack" size={15} />
              {Math.round((burst.done / burst.total) * 100)}%
            </p>
          )
        )}

        {/* 工具列/右 */}
        <div className={`glass ${styles.tools}`}>
          <button type="button" className={styles.tool} onClick={doUndo} disabled={history.length === 0} aria-label="撤回" title="撤回">
            <Icon name="undo" />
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
          <button type="button" className={styles.tool} onClick={() => goTo('setup')} aria-label="分類設定" title="分類設定">
            <Icon name="sliders" />
          </button>
          <button
            type="button"
            className={`${styles.tool} ${isBookmarked ? styles.toolOn : ''}`}
            onClick={doBookmark}
            aria-pressed={isBookmarked}
            aria-label="書籤"
            title="書籤：下次從這張開始（B）"
          >
            <Icon name={isBookmarked ? 'bookmarkOn' : 'bookmark'} />
          </button>
          {fullscreen.supported && (
            <button
              type="button"
              className={styles.tool}
              onClick={fullscreen.toggle}
              aria-pressed={fullscreen.on}
              aria-label={fullscreen.on ? '離開全螢幕' : '全螢幕'}
              title={fullscreen.on ? '離開全螢幕（F）' : '全螢幕（F）'}
            >
              <Icon name={fullscreen.on ? 'shrink' : 'expand'} />
            </button>
          )}
          <button type="button" className={styles.tool} onClick={() => setOverlay('help')} aria-label="說明" title="說明">?</button>
          <Button variant="primary" size="sm" onClick={() => goTo('review')}>檢查結果</Button>
        </div>

        {/* 目前照片 */}
        <figure className={`${styles.stage} ${burstOpen ? styles.stageCompare : ''}`}>
          {error || (url && url === brokenUrl) ? (
            <p className={styles.error}>這張讀不到</p>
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
          {feedback && fbCategory && overlay !== 'zoom' && (
            <span key={feedback.n} className={styles.toast} style={{ '--fb': fbCategory.color } as CSSProperties} aria-hidden="true">
              → {fbCategory.name}{feedback.count > 1 ? ` ×${feedback.count}` : ''}
            </span>
          )}
          {notice && overlay !== 'zoom' && (
            <span key={notice.n} className={`${styles.toast} ${styles.notice}`} aria-hidden="true">{notice.text}</span>
          )}
        </figure>

        {/* 計畫一：整個畫面的邊框閃一下分類色 */}
        {feedback && fbCategory && (
          <div key={feedback.n} className={styles.edge} style={{ '--fb': fbCategory.color } as CSSProperties} aria-hidden="true" />
        )}

        {/* 連拍比較 */}
        {burstOpen && (
          <BurstStrip
            members={members}
            photos={photos}
            cursor={cursor}
            assignments={assignments}
            categories={categories}
            thumbs={thumbs}
            onPick={jumpTo}
            onClose={() => setBurstGroup(null)}
          />
        )}

        {/* 狀態提示：檔名 + 目前分類 */}
        <p className={`glass ${styles.status}`} aria-live="polite">
          <b>{current?.name}</b>
          {currentCategory && (
            <span className={styles.statusCategory}>
              <i style={{ background: currentCategory.color }} />
              {currentCategory.name}
            </span>
          )}
          {allDone && <span>全部分好了</span>}
          {sortMode === 'unsorted' && unsortedCount > 0 && (
            <button type="button" className={styles.statusUndo} onClick={() => setSortMode('all')}>看全部</button>
          )}
        </p>

        <BottomBar
          categories={categories}
          activeId={current ? assignments[current.id] : undefined}
          flashId={feedback?.categoryId ?? null}
          canPrev={cursor > 0}
          canNext={cursor < photos.length - 1}
          onAssign={(id) => doAssign(id)}
          onPrev={() => step(-1)}
          onNext={() => step(1)}
          onZoom={() => setOverlay('zoom')}
          onHelp={() => setOverlay('help')}
        />
      </div>

      {/* 放大：黑底、照片撐滿畫面（像看相片的全螢幕）。空白鍵、Esc 或點一下關閉；分類鍵、← → 照常可用 */}
      {overlay === 'zoom' && (
        <div className={styles.viewer} role="dialog" aria-modal="true" aria-label={`放大：${current?.name ?? ''}`} onClick={() => setOverlay(null)}>
          {url && <img src={url} alt={current?.name} draggable={false} />}
          <p className={styles.viewerInfo}>
            {currentCategory && <i style={{ background: currentCategory.color }} />}
            {current?.name}
            {photos.length > 1 && <span>{cursor + 1} / {photos.length}</span>}
          </p>
          {feedback && fbCategory && (
            <span key={feedback.n} className={styles.toast} style={{ '--fb': fbCategory.color } as CSSProperties} aria-hidden="true">
              → {fbCategory.name}{feedback.count > 1 ? ` ×${feedback.count}` : ''}
            </span>
          )}
          {notice && <span key={notice.n} className={`${styles.toast} ${styles.notice}`} aria-hidden="true">{notice.text}</span>}
        </div>
      )}

      <HelpDialog open={overlay === 'help'} onClose={() => setOverlay(null)} />

      {/* 總覽：看很多張縮圖，點一下跳過去 */}
      {overlay === 'overview' && (
        <Overview
          source={source}
          photos={photos}
          assignments={assignments}
          categories={categories}
          cursor={cursor}
          bookmark={bookmark}
          groupOf={groupOf}
          batchStarts={starts}
          size={settings.overviewSize}
          onSize={(overviewSize) => updateSettings({ overviewSize })}
          onJump={(index) => {
            logEvent('overview_jump', { from: cursor, to: index })
            if (sortMode === 'unsorted' && assignments[photos[index].id]) setSortMode('all')
            setBurstGroup(null)
            jumpTo(index)
            setOverlay(null)
          }}
          onClose={() => setOverlay(null)}
        />
      )}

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
            <Button onClick={() => goTo('review')}>檢查結果</Button>
          </>
        }
      >
        <ul className={styles.batchCounts}>
          {doneCounts.map(({ c, n }) => (
            <li key={c.id}><i style={{ background: c.color }} />{c.name}<b>{n}</b></li>
          ))}
        </ul>
        {batchDone + 1 < starts.length && <p className={styles.batchMore}>還有 {starts.length - batchDone - 1} 批</p>}
      </Dialog>
    </Ambient>
  )
}
