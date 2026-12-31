import { DownloadMarkedAsSeenMessage, DownloadMessage, Resource, SeenAfterDownload } from "types"
import { COMMANDS } from "@shared/constants"
import logger from "@shared/logger"
import { chromePageStorage } from "../tracking/pageStorage"
import { markActivitiesAsSeen, markResourcesAsSeen } from "../tracking/tracking"

type EndedDownload = Pick<DownloadMessage, "courseLink" | "resources" | "seenAfterDownload">

// All pages share one storage entry, so two downloads that end together must not overwrite
// each other
let previousMarking: Promise<void> = Promise.resolve()

function getListedResourcesOf(savedResources: Resource[], listedResources: Resource[]): Resource[] {
  const savedHrefs = new Set(savedResources.map((resource) => resource.href))
  return listedResources.filter(({ href, folderArchiveURL }) => {
    const isSavedInFolderArchive =
      folderArchiveURL !== undefined && savedHrefs.has(folderArchiveURL)
    return savedHrefs.has(href) || isSavedInFolderArchive
  })
}

async function storeAsSeen(
  pageLink: string,
  { listedResources, includesActivities }: SeenAfterDownload,
  seenResources: Resource[],
  hasEveryFileFailed: boolean
) {
  const storedPageData = await chromePageStorage.getPageData(pageLink)
  if (!storedPageData) {
    return
  }

  const pageDataWithSeenResources = markResourcesAsSeen(
    storedPageData,
    listedResources,
    seenResources
  )
  const marksActivities = includesActivities && !hasEveryFileFailed
  const updatedPageData = marksActivities
    ? markActivitiesAsSeen(pageDataWithSeenResources)
    : pageDataWithSeenResources
  await chromePageStorage.setPageData(pageLink, updatedPageData)
}

// Nobody listens when the tab was closed or shows another page by now
async function tellPage(tabId: number, pageLink: string) {
  try {
    await chrome.tabs.sendMessage(tabId, {
      command: COMMANDS.DOWNLOAD_MARKED_AS_SEEN,
      pageLink,
    } satisfies DownloadMarkedAsSeenMessage)
  } catch (err) {
    logger.debug(err)
  }
}

/**
 * Marks the resources that a download saved as seen on the page it was started from, and tells
 * that page. A resource that failed or was cancelled stays as it is. Done here and not in the
 * page, because the page can be closed long before the last file is saved.
 */
export async function markSavedResourcesAsSeen(
  { courseLink, resources, seenAfterDownload }: EndedDownload,
  savedResources: Resource[],
  tabId?: number
): Promise<void> {
  if (seenAfterDownload === undefined) {
    return
  }

  const seenResources = getListedResourcesOf(savedResources, seenAfterDownload.listedResources)
  const hasEveryFileFailed = resources.length > 0 && savedResources.length === 0
  const marking = previousMarking.then(() =>
    storeAsSeen(courseLink, seenAfterDownload, seenResources, hasEveryFileFailed)
  )
  previousMarking = marking.catch(() => {})
  await marking

  if (tabId !== undefined) {
    await tellPage(tabId, courseLink)
  }
}
