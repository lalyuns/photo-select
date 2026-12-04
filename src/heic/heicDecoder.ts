// 把 HEIC／HIF 解碼工作分給背景執行緒（Web Worker）。
//   快車道 1 個：預覽圖、縮圖（幾十毫秒），永遠不會被大圖卡住
//   慢車道 2 個：完整解碼（每張 1～3 秒），可以兩張同時做
// 閒置 30 秒就關掉執行緒，釋放記憶體（完整解碼一張要好幾百 MB）。
import type { HeicRequest, HeicResponse } from './heic.worker'

export type HeicMode = HeicRequest['mode']

/** 數字越小越先做：0 目前看的照片、1 縮圖、2 連拍分析 */
export type Priority = 0 | 1 | 2

interface Task {
  req: Omit<HeicRequest, 'id'>
  priority: Priority
  /** 開始前再確認一次還要不要（例如使用者已經跳過這張） */
  cancelled?: () => boolean
  resolve(blob: Blob): void
  reject(e: Error): void
}

interface Lane {
  size: number
  queue: Task[]
  workers: { worker: Worker; busy: boolean; idleTimer?: ReturnType<typeof setTimeout> }[]
}

const IDLE_MS = 30_000
const lanes: Record<'fast' | 'full', Lane> = {
  fast: { size: 1, queue: [], workers: [] },
  full: { size: typeof navigator !== 'undefined' && navigator.hardwareConcurrency >= 6 ? 2 : 1, queue: [], workers: [] },
}

let nextId = 1
const pending = new Map<number, Task>()

function spawn(lane: Lane) {
  const worker = new Worker(new URL('./heic.worker.ts', import.meta.url), { type: 'module', name: 'heic' })
  const slot = { worker, busy: false } as Lane['workers'][number]
  worker.onmessage = (event: MessageEvent<HeicResponse>) => {
    const res = event.data
    const task = pending.get(res.id)
    pending.delete(res.id)
    if (task) {
      if ('blob' in res) task.resolve(res.blob)
      else task.reject(new Error(res.error))
    }
    slot.busy = false
    pump(lane)
  }
  worker.onerror = () => {
    // 執行緒掛了（多半是記憶體不夠）：這個工作失敗，換一個新的執行緒
    for (const [id, task] of pending) if ((task as Task & { slot?: unknown }).slot === slot) {
      pending.delete(id)
      task.reject(new Error('解碼失敗'))
    }
    worker.terminate()
    lane.workers.splice(lane.workers.indexOf(slot), 1)
    pump(lane)
  }
  lane.workers.push(slot)
  return slot
}

function pump(lane: Lane) {
  while (lane.queue.length) {
    let slot = lane.workers.find((w) => !w.busy)
    if (!slot && lane.workers.length < lane.size) slot = spawn(lane)
    if (!slot) return
    const task = lane.queue.shift()!
    if (task.cancelled?.()) {
      task.reject(new Error('dropped'))
      continue
    }
    clearTimeout(slot.idleTimer)
    slot.idleTimer = undefined
    slot.busy = true
    const id = nextId++
    pending.set(id, Object.assign(task, { slot }))
    slot.worker.postMessage({ ...task.req, id } satisfies HeicRequest)
  }
  // 閒置的執行緒過一陣子關掉
  for (const slot of lane.workers) {
    if (slot.busy || slot.idleTimer) continue
    slot.idleTimer = setTimeout(() => {
      if (slot.busy) return
      slot.worker.terminate()
      lane.workers.splice(lane.workers.indexOf(slot), 1)
    }, IDLE_MS)
  }
}

/**
 * 解碼一張 HEIC／HIF，回傳 JPEG。
 * 排隊時依 priority 插隊：使用者正在看的照片不會被幾千張連拍分析卡住。
 */
export function decodeHeic(file: Blob, mode: HeicMode, max: number, cancelled?: () => boolean, priority: Priority = mode === 'thumb' ? 1 : 0): Promise<Blob> {
  const lane = mode === 'full' ? lanes.full : lanes.fast
  return new Promise((resolve, reject) => {
    const task: Task = { req: { file, mode, max }, priority, cancelled, resolve, reject }
    // 插在第一個「比自己不重要」的工作前面（同等級照先來後到）
    const at = lane.queue.findIndex((t) => t.priority > priority)
    if (at < 0) lane.queue.push(task)
    else lane.queue.splice(at, 0, task)
    pump(lane)
  })
}
