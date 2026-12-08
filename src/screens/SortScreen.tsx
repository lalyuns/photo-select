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
import { createThumbnailCache } from '../sources/thumbnails'
import { batchIndexOf, computeBatches, groupMembers, useAppStore } from '../store/useAppStore'
import styles from './SortScreen.module.css'

type Overlay = 'zoom' | 'help' | 'batch' | 'overview' | null

interface Feedback {
  categoryId: string
  count: number
  n: number
}

function batchStarts() {
  const { photos, settings, groupOf, sortMode } = useAppStore.getState()
  if (sortMode === 'unsorted') return [0]
  return computeBatches(photos.length, settings.batchOn ? settings.batchSize : null, groupOf)
}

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
  const { jumpTo, goTo, setSortMode, updateSettings } = useAppStore.getState()

  const current = photos[cursor]
  const { url, error, loading } = usePhotoWindow(source, photos, cursor)

  const [overlay, setOverlay] = useState<Overlay>(null)
  const fullscreen = useFullscreen()
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [batchDone, setBatchDone] = useState(0)
  const overlayRef = useRef<Overlay>(null)
  useEffect(() => {
    overlayRef.current = overlay
  }, [overlay])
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

  const [brokenUrl, setBrokenUrl] = useState<string | null>(null)

  const [burstGroup, setBurstGroup] = useState<number | null>(null)
  const burstRef = useRef<number | null>(null)
  useEffect(() => {
    burstRef.current = burstGroup
  }, [burstGroup])
  const burstOpen = burstGroup !== null && groupOf?.[cursor] === burstGroup
  const thumbs = useMemo(() => (source ? createThumbnailCache(source, { width: 240, max: 60 }) : null), [source])
  useEffect(() => () => thumbs?.dispose(), [thumbs])

  function toggleBurst() {
    const { groupOf, cursor } = useAppStore.getState()
    if (burstRef.current !== null) {
      setBurstGroup(null)
      return
    }
    if (groupMembers(groupOf, cursor).length < 2 || !groupOf) return
    setBurstGroup(groupOf[cursor])
  }

  function doAssign(categoryId: string, group = false) {
    const before = useAppStore.getState()
    const groupIdx = groupMembers(before.groupOf, before.cursor)
    const members = group ? groupIdx.length : 1
    const comparing = burstRef.current !== null && groupIdx.length > 1
    if (members > 1) before.assignGroup(categoryId)
    else before.assign(categoryId)

    if (comparing) {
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

    const starts = batchStarts()
    if (starts.length > 1) {
      const b = batchIndexOf(starts, before.cursor)
      const end = starts[b + 1] ?? after.photos.length
      const complete = after.photos.slice(starts[b], end).every((p) => after.assignments[p.id])
      if (complete && after.cursor >= end) {
        setBatchDone(b)
        setOverlay('batch')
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

  useEffect(() => {
    let shiftAlone = false
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Shift') {
        if (!e.repeat) shiftAlone = true
        return
      }
      shiftAlone = false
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

  useEffect(() => {
    if (!feedback) return
    const timer = setTimeout(() => setFeedback(null), 700)
    return () => clearTimeout(timer)
  }, [feedback])

  const unsortedCount = photos.reduce((n, p) => n + (assignments[p.id] ? 0 : 1), 0)

  useEffect(() => {
    if (sortMode !== 'unsorted' || unsortedCount > 0) return
    const timer = setTimeout(() => goTo('review'), 700)
    return () => clearTimeout(timer)
  }, [sortMode, unsortedCount, goTo])

  const starts = sortMode === 'unsorted' ? [0] : computeBatches(photos.length, settings.batchOn ? settings.batchSize : null, groupOf)
  const batch = batchIndexOf(starts, cursor)
  const batchStart = starts[batch]
  const batchEnd = starts[batch + 1] ?? photos.length
  const batched = starts.length > 1
  const batchPhotos = batched ? photos.slice(batchStart, batchEnd) : photos

  const members = groupMembers(groupOf, cursor)
  const inBurst = members.length > 1

  const currentCategory = current ? categories.find((c) => c.id === assignments[current.id]) : undefined
  const allDone = photos.length > 0 && unsortedCount === 0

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

          {feedback && fbCategory && overlay !== 'zoom' && (
            <span key={feedback.n} className={styles.toast} style={{ '--fb': fbCategory.color } as CSSProperties} aria-hidden="true">
              → {fbCategory.name}{feedback.count > 1 ? ` ×${feedback.count}` : ''}
            </span>
          )}
          {notice && overlay !== 'zoom' && (
            <span key={notice.n} className={`${styles.toast} ${styles.notice}`} aria-hidden="true">{notice.text}</span>
          )}
        </figure>

        {feedback && fbCategory && (
          <div key={feedback.n} className={styles.edge} style={{ '--fb': fbCategory.color } as CSSProperties} aria-hidden="true" />
        )}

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
            if (sortMode === 'unsorted' && assignments[photos[index].id]) setSortMode('all')
            setBurstGroup(null)
            jumpTo(index)
            setOverlay(null)
          }}
          onClose={() => setOverlay(null)}
        />
      )}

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
