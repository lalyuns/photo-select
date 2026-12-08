import type { HeicRequest, HeicResponse } from './heic.worker'

export type HeicMode = HeicRequest['mode']

export type Priority = 0 | 1 | 2

interface Task {
  req: Omit<HeicRequest, 'id'>
  priority: Priority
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
  for (const slot of lane.workers) {
    if (slot.busy || slot.idleTimer) continue
    slot.idleTimer = setTimeout(() => {
      if (slot.busy) return
      slot.worker.terminate()
      lane.workers.splice(lane.workers.indexOf(slot), 1)
    }, IDLE_MS)
  }
}

export function decodeHeic(file: Blob, mode: HeicMode, max: number, cancelled?: () => boolean, priority: Priority = mode === 'thumb' ? 1 : 0): Promise<Blob> {
  const lane = mode === 'full' ? lanes.full : lanes.fast
  return new Promise((resolve, reject) => {
    const task: Task = { req: { file, mode, max }, priority, cancelled, resolve, reject }
    const at = lane.queue.findIndex((t) => t.priority > priority)
    if (at < 0) lane.queue.push(task)
    else lane.queue.splice(at, 0, task)
    pump(lane)
  })
}
