import { COMMANDS } from "@shared/constants"
import { getCourseDownloadId } from "@shared/helpers"

const DASHBOARD_DOWNLOAD_COMMANDS = [
  COMMANDS.DASHBOARD_DOWNLOAD_COURSE,
  COMMANDS.DASHBOARD_DOWNLOAD_NEW,
]

/**
 * Tells whether a download was started on the dashboard. A download that was started on the
 * page of a course is reported to every popup, too, but its end is told to that page only.
 */
export function isDashboardDownload(downloadId: string, courseLink: string): boolean {
  return DASHBOARD_DOWNLOAD_COMMANDS.some(
    (command) => downloadId === getCourseDownloadId(command, { link: courseLink })
  )
}

const END_DISPLAY_MS = 2000
const MAX_WAIT_FOR_UPDATED_COURSE_MS = 6000

interface EndedDownload {
  isEndShown: boolean
  isCourseUpdated: boolean
  timers: ReturnType<typeof setTimeout>[]
}

/**
 * Tells when the card of a course may show the course again after a download: once the end of
 * the download was shown for a moment and the page has told what the course announces now.
 * Until then the card would offer files again that were just saved. The page is not waited
 * for longer than a few seconds, and `onOver` tells whether it has sent the course.
 */
export function createDownloadEndTracker(
  onOver: (courseLink: string, isCourseUpdated: boolean) => void
) {
  const endedDownloads = new Map<string, EndedDownload>()
  // The page can tell what a course announces before the popup hears that the download is over
  const coursesUpdatedBeforeEnd = new Set<string>()

  function forget(courseLink: string) {
    endedDownloads.get(courseLink)?.timers.forEach(clearTimeout)
    endedDownloads.delete(courseLink)
    coursesUpdatedBeforeEnd.delete(courseLink)
  }

  function finish(courseLink: string, { isCourseUpdated }: EndedDownload) {
    forget(courseLink)
    onOver(courseLink, isCourseUpdated)
  }

  return {
    /** Also to be called when the next download of the course starts. */
    forget,
    forgetAll() {
      Array.from(endedDownloads.keys()).forEach(forget)
      coursesUpdatedBeforeEnd.clear()
    },
    downloadHasEnded(courseLink: string) {
      const isCourseUpdated = coursesUpdatedBeforeEnd.has(courseLink)
      forget(courseLink)
      const endedDownload: EndedDownload = { isEndShown: false, isCourseUpdated, timers: [] }
      endedDownload.timers = [
        setTimeout(() => {
          endedDownload.isEndShown = true
          if (endedDownload.isCourseUpdated) {
            finish(courseLink, endedDownload)
          }
        }, END_DISPLAY_MS),
        setTimeout(() => finish(courseLink, endedDownload), MAX_WAIT_FOR_UPDATED_COURSE_MS),
      ]
      endedDownloads.set(courseLink, endedDownload)
    },
    courseWasUpdated(courseLink: string) {
      const endedDownload = endedDownloads.get(courseLink)
      if (endedDownload === undefined) {
        coursesUpdatedBeforeEnd.add(courseLink)
        return
      }

      endedDownload.isCourseUpdated = true
      if (endedDownload.isEndShown) {
        finish(courseLink, endedDownload)
      }
    },
  }
}
