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
      if (state.source !== prev.source) return
      clearTimeout(timer)
      timer = setTimeout(save, DELAY)
    })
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
