/**
 * Tells when the card of a course may show the course again after a download: once the end of
 * the download was shown for a moment and the page has told what the course announces now.
 * Until then the card would offer files again that were just saved.
 */
export function createDownloadEndTracker() {
  const coursesWithShownEnd = new Set<string>()
  const coursesUpdatedAfterDownload = new Set<string>()

  function isDownloadOver(courseLink: string): boolean {
    return coursesWithShownEnd.has(courseLink) && coursesUpdatedAfterDownload.has(courseLink)
  }

  return {
    forget(courseLink: string) {
      coursesWithShownEnd.delete(courseLink)
      coursesUpdatedAfterDownload.delete(courseLink)
    },
    forgetAll() {
      coursesWithShownEnd.clear()
      coursesUpdatedAfterDownload.clear()
    },
    /** Returns whether the download of the course is over now. */
    endWasShown(courseLink: string): boolean {
      coursesWithShownEnd.add(courseLink)
      return isDownloadOver(courseLink)
    },
    /** Returns whether the download of the course is over now. */
    courseWasUpdated(courseLink: string): boolean {
      coursesUpdatedAfterDownload.add(courseLink)
      return isDownloadOver(courseLink)
    },
  }
}
