// 畫面 A：開始・選相冊（Figma 01）。
// 「選擇照片資料夾」用 Chrome 讀取本機資料夾；不支援的瀏覽器改提示用示範照片。
import { useEffect, useState } from 'react'
import { Ambient } from '../components/Ambient'
import { HelpDialog } from '../components/HelpDialog'
import { Button } from '../components/ui/Button'
import { Dialog } from '../components/ui/Dialog'
import { Icon } from '../components/ui/Icon'
import { useInstallPrompt } from '../hooks/useInstallPrompt'
import { DEMO_ALBUMS, demoUrl, type DemoAlbum } from '../sources/demoAlbums'
import { createDirectoryPhotoSource } from '../sources/DirectoryPhotoSource'
import { formatUnsupported } from '../sources/fileNames'
import { ensurePermission, pickDirectory, supportsFolderAccess } from '../sources/fsAccess'
import { createMockPhotoSource } from '../sources/MockPhotoSource'
import {
  applyRecord, deleteRecord, findRecord, getRecord, listRecords, newRecordId,
  type FolderRecord, type RecordSummary,
} from '../sources/records'
import { logEvent } from '../research/eventLog'
import { useAppStore } from '../store/useAppStore'
import type { PhotoEntry, PhotoSource } from '../types/source'
import styles from './StartScreen.module.css'

interface AlbumCard {
  album: DemoAlbum
  photoCount: number
  skippedCount: number
}

type OpenDialog = 'local' | 'unsupported' | 'error' | 'help' | 'record' | null

/** 掃描完、發現這個資料夾有整理紀錄，等使用者選要怎麼開 */
interface Found {
  source: PhotoSource
  photos: PhotoEntry[]
  unsupported: Record<string, number>
  record: FolderRecord
  assignments: Record<string, string>
  archived: Record<string, import('../types/model').ArchivedInfo>
}

/** 紀錄清單最多顯示幾筆 */
const SHOW_RECORDS = 4

const shortDate = (t: number) =>
  new Date(t).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })

export function StartScreen() {
  const [cards, setCards] = useState<AlbumCard[]>([])
  const [dialog, setDialog] = useState<OpenDialog>(null)
  /** 對話框裡的補充說明，例如「HEIC 3 個、RAW 4 個」或錯誤訊息 */
  const [detail, setDetail] = useState('')
  const [scanning, setScanning] = useState(false)
  /** 整理紀錄（老師回饋 2） */
  const [records, setRecords] = useState<RecordSummary[]>([])
  const [found, setFound] = useState<Found | null>(null)
  const installer = useInstallPrompt()

  useEffect(() => {
    listRecords().then(setRecords)
  }, [])

  // 掃描每個示範相冊，算出張數
  useEffect(() => {
    Promise.all(
      DEMO_ALBUMS.map(async (album) => {
        const { photos, unsupported } = await createMockPhotoSource(album).scan()
        const skippedCount = Object.values(unsupported).reduce((a, b) => a + b, 0)
        return { album, photoCount: photos.length, skippedCount }
      }),
    ).then(setCards)
  }, [])

  /** 掃描來源 → 有紀錄就問要怎麼開，沒有就進分類設定 */
  async function load(source: PhotoSource, fromRecord?: RecordSummary) {
    setScanning(true)
    try {
      const { photos, unsupported } = await source.scan()
      if (photos.length === 0) {
        setDetail(formatUnsupported(unsupported))
        setDialog('unsupported')
        return
      }
      const match = await findRecord(source, photos)
      if (match) {
        const { assignments, archived } = applyRecord(match.record, photos)
        if (Object.keys(assignments).length + Object.keys(archived).length > 0) {
          setFound({ source, photos, unsupported, record: match.record, assignments, archived })
          setDialog('record')
          return
        }
      }
      if (fromRecord) {
        // 從紀錄開啟卻對不上：多半是選錯資料夾
        setDetail(`「${source.label}」裡找不到紀錄中的照片，可能選錯資料夾了（紀錄是「${fromRecord.label}」）。`)
        setDialog('error')
        return
      }
      startFresh(source, photos, unsupported)
    } catch (e) {
      setDetail(e instanceof Error ? e.message : String(e))
      setDialog('error')
    } finally {
      setScanning(false)
    }
  }

  function startFresh(source: PhotoSource, photos: PhotoEntry[], unsupported: Record<string, number>) {
    const { loadPhotos, goTo } = useAppStore.getState()
    loadPhotos(source, photos, unsupported, { recordId: newRecordId(), assignments: {}, archived: {}, cursor: 0 })
    goTo('setup')
  }

  /** 照紀錄開啟：sort = 接著整理還沒分類的；review = 檢查、修改分類 */
  function openWithRecord(mode: 'sort' | 'review') {
    if (!found) return
    const { source, photos, unsupported, record, assignments, archived } = found
    const { loadPhotos, setSortMode, goTo } = useAppStore.getState()
    loadPhotos(source, photos, unsupported, { recordId: record.id, assignments, archived, cursor: record.cursor })
    logEvent('record', { action: 'open', mode, sorted: Object.keys(assignments).length, archived: Object.keys(archived).length })
    setDialog(null)
    const unsorted = photos.length - Object.keys(assignments).length
    if (mode === 'sort' && unsorted > 0) {
      setSortMode('unsorted')
      goTo('sort')
    } else goTo('review')
  }

  /** 不用舊紀錄，整組重新分類（已經歸檔的複本不受影響） */
  async function restart() {
    if (!found) return
    await deleteRecord(found.record.id)
    logEvent('record', { action: 'restart' })
    setRecords((list) => list.filter((r) => r.id !== found.record.id))
    setDialog(null)
    startFresh(found.source, found.photos, found.unsupported)
  }

  async function removeRecord(id: string) {
    await deleteRecord(id)
    logEvent('record', { action: 'delete' })
    setRecords((list) => list.filter((r) => r.id !== id))
  }

  /** 從整理紀錄開啟：示範相冊直接開；資料夾在 App 模式下直接用存著的 handle，否則請使用者再選一次 */
  async function openRecord(summary: RecordSummary) {
    if (summary.kind === 'demo') {
      const album = DEMO_ALBUMS.find((a) => a.id === summary.albumId)
      if (album) return load(createMockPhotoSource(album), summary)
      setDetail('找不到這個示範相冊。')
      setDialog('error')
      return
    }
    if (!supportsFolderAccess()) {
      setDialog('local')
      return
    }
    try {
      const record = await getRecord(summary.id)
      if (record?.handle && (await ensurePermission(record.handle, 'read'))) {
        return load(createDirectoryPhotoSource(record.handle), summary)
      }
      const dir = await pickDirectory('source')
      logEvent('picker', { purpose: 'source', result: dir ? 'granted' : 'cancelled', record: true })
      if (dir) await load(createDirectoryPhotoSource(dir), summary)
    } catch (e) {
      setDetail(e instanceof Error ? e.message : String(e))
      setDialog('error')
    }
  }

  async function openAlbum(album: DemoAlbum) {
    await load(createMockPhotoSource(album))
  }

  // 選本機資料夾 → 掃描 → 進入分類設定（或照紀錄開啟）
  async function openFolder() {
    if (!supportsFolderAccess()) {
      logEvent('picker', { purpose: 'source', result: 'unsupported' })
      setDialog('local')
      return
    }
    try {
      const dir = await pickDirectory('source')
      // H5：使用者願不願意授權
      logEvent('picker', { purpose: 'source', result: dir ? 'granted' : 'cancelled' })
      if (!dir) return // 使用者按了取消
      await load(createDirectoryPhotoSource(dir))
    } catch (e) {
      logEvent('picker', { purpose: 'source', result: 'error' })
      setDetail(e instanceof Error ? e.message : String(e))
      setDialog('error')
    }
  }

  // 紀錄對話框要顯示的數字
  const foundSorted = found ? Object.keys(found.assignments).length : 0
  const foundArchived = found ? Object.keys(found.archived).length : 0
  const foundUnsorted = found ? found.photos.length - foundSorted : 0

  return (
    <Ambient photo={demoUrl('IMG_2381.jpg')}>
      <main className={styles.page}>
        <p className={styles.brand}>照片篩選器</p>
        <h1 className={styles.hero}>一張接一張，整理不中斷。</h1>
        <p className={styles.lead}>選一個資料夾，看一張、按一個鍵，照片就有了去處。</p>

        <div className={styles.cta}>
          <Button variant="primary" className={styles.pick} onClick={openFolder} disabled={scanning}>
            <Icon name="folder" />
            {scanning ? '掃描中…' : '選擇照片資料夾'}
          </Button>
          <span className={styles.hint}>支援 JPEG、PNG</span>
        </div>

        <p className={styles.privacy}>
          <Icon name="lock" size={15} />
          <b>照片留在本機，免上傳。</b>
          <span>只讀取你選的資料夾；歸檔時另存複本，原檔不動。</span>
        </p>

        {installer.available && (
          <button type="button" className={styles.install} onClick={installer.install}>
            安裝成 App：從 Dock 打開，不用開瀏覽器
          </button>
        )}

        {records.length > 0 && (
          <section className={`glass ${styles.records}`} aria-labelledby="records-title">
            <h2 id="records-title">整理紀錄</h2>
            <ul>
              {records.slice(0, SHOW_RECORDS).map((r) => (
                <li key={r.id}>
                  <span className={styles.recordText}>
                    <b>{r.label}</b>
                    <span>
                      已分 {r.sortedCount} / {r.photoCount} 張
                      {r.archivedCount > 0 && `・已歸檔 ${r.archivedCount} 張`}・{shortDate(r.updatedAt)}
                    </span>
                  </span>
                  <Button variant="primary" size="md" onClick={() => openRecord(r)} disabled={scanning}>開啟</Button>
                  <button type="button" className={styles.recordDelete} onClick={() => removeRecord(r.id)} aria-label={`刪除「${r.label}」的紀錄`} title="刪除紀錄（照片和複本不受影響）">×</button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <p className={styles.or}>或選擇示範相冊</p>

        <ul className={styles.albums}>
          {cards.map(({ album, photoCount, skippedCount }) => (
            <li key={album.id}>
              <button
                type="button"
                className={`glass ${styles.album} ${album.cover ? '' : styles.textOnly}`}
                onClick={() => openAlbum(album)}
              >
                {album.cover && <img className={styles.cover} src={demoUrl(album.cover)} alt="" />}
                <span className={styles.meta}>
                  <b>{album.label}</b>
                  <span>
                    {photoCount > 0
                      ? `${photoCount} 張照片`
                      : `${skippedCount} 個檔案，沒有支援的格式`}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>

        <button type="button" className={styles.help} onClick={() => setDialog('help')}>
          說明
        </button>
      </main>

      {/* Figma「說明｜選擇本機照片」：瀏覽器不支援時才會出現 */}
      <Dialog
        open={dialog === 'local'}
        title="選擇本機照片"
        onClose={() => setDialog(null)}
        actions={
          <>
            <Button variant="primary" onClick={() => openAlbum(DEMO_ALBUMS[0])}>使用示範照片</Button>
            <Button onClick={() => setDialog(null)}>返回</Button>
          </>
        }
      >
        <p>讀取本機資料夾需要 Chrome 或 Edge。</p>
        <p>可以先用示範照片試試看。</p>
      </Dialog>

      {/* Figma「提示｜沒有支援格式」 */}
      <Dialog
        open={dialog === 'unsupported'}
        title="沒有支援的照片"
        onClose={() => setDialog(null)}
        actions={<Button variant="primary" onClick={() => setDialog(null)}>重新選擇</Button>}
      >
        <p>目前支援 JPEG、PNG；請選其他相冊。</p>
        {detail && <p>這裡有 {detail}，暫時無法整理。</p>}
      </Dialog>

      <Dialog
        open={dialog === 'error'}
        title="無法讀取這個資料夾"
        onClose={() => setDialog(null)}
        actions={<Button variant="primary" onClick={() => setDialog(null)}>重新選擇</Button>}
      >
        <p>{detail}</p>
      </Dialog>

      {/* 老師回饋 2：這個資料夾整理過，可以接著做或修改分類 */}
      <Dialog
        open={dialog === 'record'}
        title="這個資料夾整理過"
        onClose={() => setDialog(null)}
        actions={
          <>
            {foundUnsorted > 0 && (
              <Button variant="primary" onClick={() => openWithRecord('sort')}>接著整理未分類的 {foundUnsorted} 張</Button>
            )}
            <Button variant={foundUnsorted > 0 ? 'secondary' : 'primary'} onClick={() => openWithRecord('review')}>檢查、修改分類</Button>
            <Button variant="ghost" onClick={restart}>重新開始</Button>
          </>
        }
      >
        <p>
          「{found?.source.label}」{found?.photos.length} 張：已分類 {foundSorted} 張
          {foundArchived > 0 && `，其中 ${foundArchived} 張已歸檔${found?.record.targetName ? `到「${found.record.targetName}」` : ''}`}。
        </p>
        <p className={styles.muted}>上次整理：{found && shortDate(found.record.updatedAt)}。改了已歸檔照片的分類，再次歸檔時會把複本搬到新的分類資料夾。</p>
      </Dialog>

      <HelpDialog open={dialog === 'help'} onClose={() => setDialog(null)} />
    </Ambient>
  )
}
