export const MAX_PROGRESS = 100
export const MAX_IN_PROGRESS = MAX_PROGRESS - 1
export const DEFAULT_PROGRESS = 5

/**
 * Computes the progress bar percentage. When `isCompleted` is explicitly `false`, the bar stays
 * below 100% so completion text and callbacks wait until the downloader reports `isDone: true`.
 */
export function calculateProgress(total: number, completed: number, isCompleted?: boolean): number {
  if (isCompleted === false) {
    if (total <= 0) {
      return DEFAULT_PROGRESS
    }
    const completedPercentage = Math.floor((completed / total) * MAX_PROGRESS)
    return Math.min(Math.max(completedPercentage, DEFAULT_PROGRESS), MAX_IN_PROGRESS)
  }

  if (total === 0) {
    return MAX_PROGRESS
  }

  const completedPercentage = Math.floor((completed / total) * MAX_PROGRESS)
  return Math.max(completedPercentage, DEFAULT_PROGRESS)
}
