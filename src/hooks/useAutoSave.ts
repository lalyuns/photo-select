// 分類或歸檔一有變動，就（稍微延遲後）把整理紀錄存進 IndexedDB。
// 歸檔完也不清掉：下次打開同一個資料夾，可以看到哪些已歸檔、再改分類。
import { useEffect } from 'react'
import { buildRecord, saveRecord } from '../sources/records'
import { useAppStore } from '../store/useAppStore'

const DELAY = 800

export function useAutoSave() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined

    function save() {
      const { source, photos, assignments, archived, cursor, recordId, bookmark } = useAppStore.getState()
      if (!source || !recordId) return
      if (Object.keys(assignments).length === 0 && Object.keys(archived).length === 0 && !bookmark) return
      void saveRecord(buildRecord({ id: recordId, source, photos, assignments, archived, cursor, bookmark }))
    }

    const unsubscribe = useAppStore.subscribe((state, prev) => {
      if (state.assignments === prev.assignments && state.cursor === prev.cursor && state.archived === prev.archived && state.bookmark === prev.bookmark) return
      if (state.source !== prev.source) return // 剛載入新資料夾，不用存
      clearTimeout(timer)
      timer = setTimeout(save, DELAY)
    })
    // 關掉分頁前把還沒存的存起來
    const flush = () => {
      if (timer) {
        clearTimeout(timer)
        save()
      }
    }
    window.addEventListener('pagehide', flush)

    return () => {
      clearTimeout(timer)
      window.removeEventListener('pagehide', flush)
      unsubscribe()
    }
  }, [])
}
