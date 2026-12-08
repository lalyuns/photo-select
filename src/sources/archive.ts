import type { ArchivedInfo, Category } from '../types/model'
import type { ArchiveTarget, PhotoEntry, PhotoSource } from '../types/source'

const CONCURRENCY = 3

export interface ArchiveJob {
  photo: PhotoEntry
  categoryId: string
  folderName: string
  from?: { folderName: string; savedAs: string }
}

export interface ArchivePlan {
  jobs: ArchiveJob[]
  unchanged: PhotoEntry[]
  skipped: PhotoEntry[]
  fresh: number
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
  signal?: AbortSignal
}): Promise<ArchiveResult> {
  const { jobs, source, target, onProgress, signal } = options
  const result: ArchiveResult = { copied: [], failed: [] }
  let next = 0
  let done = 0
  onProgress?.({ done, total: jobs.length })

  async function worker() {
    while (next < jobs.length && !signal?.aborted) {
      const job = jobs[next++]
      try {
        const file = await source.getFile(job.photo.id)
        const savedAs = await target.copy(file, job.folderName)
        let moved = false
        if (job.from && target.removeCopy) {
          moved = await target.removeCopy(job.from.folderName, job.from.savedAs, file.size).catch(() => false)
        }
        result.copied.push({ job, savedAs, moved })
      } catch (e) {
        result.failed.push({ job, reason: describeError(e) })
      }
      done++
      onProgress?.({ done, total: jobs.length, current: job.photo.name })
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, jobs.length) }, worker))
  return result
}

function describeError(e: unknown): string {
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
