import type { DownloadFailure } from "@shared/downloadFailure"

const FULL_PERCENT = 100

export interface ProgressCounts {
  total: number
  completed: number
  errors: number
  isDone?: boolean
  isPending?: boolean
}

export interface DownloadProgress {
  completed: number
  // A failed file is taken out of the total of the downloader, so both together are all the files
  attempted: number
  failed: number
  percent: number
  isDone: boolean
  isPending: boolean
}

export interface DownloadResult {
  completed: number
  failed: number
  failures: DownloadFailure[]
  loginRequired: boolean
  wasCancelled: boolean
}

export function getPercent(completed: number, total: number): number {
  if (total === 0) return FULL_PERCENT
  return Math.min(FULL_PERCENT, Math.floor((completed / total) * FULL_PERCENT))
}

export function toDownloadProgress(counts: ProgressCounts): DownloadProgress {
  const { total, completed, errors, isDone = false, isPending = false } = counts
  return {
    completed,
    attempted: total + errors,
    failed: errors,
    percent: getPercent(completed, total),
    isDone,
    isPending,
  }
}

export function getPendingProgress(expectedTotal: number): DownloadProgress {
  return toDownloadProgress({ total: expectedTotal, completed: 0, errors: 0, isPending: true })
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  const noun = count === 1 ? singular : plural
  return `${count} ${noun}`
}
