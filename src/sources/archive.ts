// 歸檔流程：把每張已分類的照片複製到對應的分類資料夾。
// 再次歸檔時是「同步」：已經放對位置的跳過；改了分類的，從舊分類資料夾搬到新的（只動複本）。
import type { ArchivedInfo, Category } from '../types/model'
import type { ArchiveTarget, PhotoEntry, PhotoSource } from '../types/source'

/** 同時複製幾張。太多會讓硬碟忙不過來，2～4 比較穩 */
const CONCURRENCY = 3

export interface ArchiveJob {
  photo: PhotoEntry
  categoryId: string
  folderName: string
  /** 改了分類：舊的複本在哪裡，新複本存好後要刪掉 */
  from?: { folderName: string; savedAs: string }
}

export interface ArchivePlan {
  jobs: ArchiveJob[]
  /** 已經在正確資料夾，不用動 */
  unchanged: PhotoEntry[]
  /** 沒有分類、所以沒有複製的照片 */
  skipped: PhotoEntry[]
  /** 第一次複製的張數 */
  fresh: number
  /** 改了分類、要搬的張數 */
  moves: number
}

export interface ArchiveResult {
  copied: { job: ArchiveJob; savedAs: string; moved: boolean }[]
  failed: { job: ArchiveJob; reason: string }[]
}

export interface ArchiveProgress {
  done: number
  total: number
  current?: string
}

/**
 * 依照分類結果排出要做的事。
 * targetName：這次要存的位置名稱。跟上次歸檔是同一個位置，才會跳過或搬移；
 * 換了位置就全部重新複製（舊位置的複本不動）。
 */
export function planArchive(
  photos: PhotoEntry[],
  assignments: Record<string, string>,
  categories: Category[],
  archived: Record<string, ArchivedInfo> = {},
  targetName?: string,
): ArchivePlan {
  const folderOf = new Map(categories.map((c) => [c.id, c.folderName]))
  const plan: ArchivePlan = { jobs: [], unchanged: [], skipped: [], fresh: 0, moves: 0 }
  for (const photo of photos) {
    const categoryId = assignments[photo.id]
    const folderName = folderOf.get(categoryId)
    if (!folderName) {
      plan.skipped.push(photo)
      continue
    }
    const before = archived[photo.id]
    const sameTarget = before && (targetName === undefined || before.targetName === targetName)
    if (sameTarget && before.folderName === folderName) {
      plan.unchanged.push(photo)
    } else if (sameTarget) {
      plan.jobs.push({ photo, categoryId, folderName, from: { folderName: before.folderName, savedAs: before.savedAs } })
      plan.moves++
    } else {
      plan.jobs.push({ photo, categoryId, folderName })
      plan.fresh++
    }
  }
  return plan
}

/** 上次歸檔到哪個位置（大多數照片的那個）；沒歸檔過回傳 undefined */
export function lastTargetName(archived: Record<string, ArchivedInfo>): string | undefined {
  const counts = new Map<string, number>()
  for (const a of Object.values(archived)) counts.set(a.targetName, (counts.get(a.targetName) ?? 0) + 1)
  let best: string | undefined
  for (const [name, n] of counts) if (!best || n > (counts.get(best) ?? 0)) best = name
  return best
}

export async function runArchive(options: {
  jobs: ArchiveJob[]
  source: PhotoSource
  target: ArchiveTarget
  onProgress?(p: ArchiveProgress): void
  /** 傳入 AbortSignal 可以中途停止（已經在複製的那幾張會做完） */
  signal?: AbortSignal
}): Promise<ArchiveResult> {
  const { jobs, source, target, onProgress, signal } = options
  const result: ArchiveResult = { copied: [], failed: [] }
  let next = 0
  let done = 0
  onProgress?.({ done, total: jobs.length })

  // 開 CONCURRENCY 個「工人」，各自從清單拿下一張來做，直到做完
  async function worker() {
    while (next < jobs.length && !signal?.aborted) {
      const job = jobs[next++]
      try {
        const file = await source.getFile(job.photo.id)
        // 先存新的，成功了才刪舊的：中途失敗最多多一份，不會少一份
        const savedAs = await target.copy(file, job.folderName)
        let moved = false
        if (job.from && target.removeCopy) {
          moved = await target.removeCopy(job.from.folderName, job.from.savedAs, file.size).catch(() => false)
        }
        result.copied.push({ job, savedAs, moved })
      } catch (e) {
        // 一張失敗不影響其他張，最後再列出失敗清單
        result.failed.push({ job, reason: describeError(e) })
      }
      done++
      onProgress?.({ done, total: jobs.length, current: job.photo.name })
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, jobs.length) }, worker))
  return result
}

/** 把瀏覽器的英文錯誤翻成使用者看得懂的話 */
export function describeError(e: unknown): string {
  const name = e instanceof DOMException ? e.name : ''
  switch (name) {
    case 'NotFoundError': return '找不到這個檔案，可能已被移動或刪除'
    case 'NotAllowedError':
    case 'SecurityError': return '沒有權限讀取或寫入這個位置'
    case 'QuotaExceededError': return '磁碟空間不足'
    case 'NoModificationAllowedError':
    case 'InvalidModificationError': return '檔案正被其他程式使用中'
    case 'NotReadableError': return '檔案讀不到，可能已損壞或在外接硬碟上被拔除'
  }
  return e instanceof Error ? e.message : String(e)
}
