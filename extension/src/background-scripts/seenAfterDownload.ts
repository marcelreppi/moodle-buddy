import { DownloadMarkedAsSeenMessage, DownloadMessage, Resource, SeenAfterDownload } from "types"
import { COMMANDS } from "@shared/constants"
import logger from "@shared/logger"
import { DownloadObserver, NO_DOWNLOAD_OBSERVER } from "./downloadObserver"
import type { FoundRevision } from "../tracking/tracking"
import { FoundRevisionNotStoredError, storeFoundRevision, storeSeenMarking } from "./trackingStore"

type TrackedDownload = Pick<DownloadMessage, "courseLink" | "seenAfterDownload">

interface SavedResource {
  /** The first resource that was saved has 1. */
  order: number
  /** What the page lists in place of the saved resource. */
  seenResources: Resource[]
  href: string
  /** The revision that the downloader found, when it is not stored yet. */
  foundRevision?: string
}

function getFoundRevisions(saved: SavedResource[]): FoundRevision[] {
  return saved.flatMap(({ href, foundRevision }) =>
    foundRevision === undefined ? [] : [{ href, lastModified: foundRevision }]
  )
}

/**
 * Marks what a download saves as seen on the page it was started from. Done in the background
 * script and not in the page, because the page can be closed long before the last file is saved.
 *
 * Every resource is stored as soon as it is saved, so that it stays seen when the browser stops
 * the background script before the download has ended.
 */
class SeenMarker implements DownloadObserver {
  // What is seen but not stored yet. It stays here when storing fails, for the next attempt.
  private unstoredResources: SavedResource[] = []
  private savedCount = 0
  private unstoredFoundRevisions: FoundRevision[] = []
  private unstoredActivityHrefs: string[]
  // A page that does not compare dates announces no update, so the revision that the request
  // of a file found is stored only together with the saved file
  private revisionsFoundWithoutComparing = new Map<string, string>()
  private storing: Promise<void> = Promise.resolve()

  constructor(
    private readonly pageLink: string,
    private readonly seenAfterDownload: SeenAfterDownload,
    private readonly tabId?: number
  ) {
    this.unstoredActivityHrefs = seenAfterDownload.seenActivityHrefs
  }

  onStart() {
    this.storeUnstored()
  }

  // Stored before the file is saved, so that the scans and downloads of other pages that are
  // stored in between are compared with it
  onRevisionFound({ href }: Resource, lastModified: string) {
    if (!this.seenAfterDownload.detectFileUpdates) {
      this.revisionsFoundWithoutComparing.set(href, lastModified)
      return
    }
    this.storing = this.storing.then(async () => {
      try {
        await storeFoundRevision(this.pageLink, href, lastModified)
      } catch (err) {
        logger.error(err)
        // Stored with the next change, unless another revision is found until then
        const unseenRevisionBefore =
          err instanceof FoundRevisionNotStoredError ? err.unseenRevisionBefore : null
        this.unstoredFoundRevisions.push({ href, lastModified, unseenRevisionBefore })
      }
    })
    this.storeUnstored()
  }

  onResourceSaved(resource: Resource) {
    this.savedCount++
    this.unstoredResources.push({
      order: this.savedCount,
      seenResources: this.getSeenResourcesOf(resource),
      href: resource.href,
      foundRevision: this.revisionsFoundWithoutComparing.get(resource.href),
    })
    this.storeUnstored()
  }

  async onEnd() {
    this.storeUnstored()
    await this.storing
    if (this.tabId !== undefined) {
      await this.tellPage(this.tabId)
    }
  }

  /**
   * The files of a folder are listed one by one, also when they are saved as its ZIP file. They
   * keep the date they are listed with, because the ZIP file has a date of its own.
   */
  private getSeenResourcesOf(savedResource: Resource): Resource[] {
    const filesOfArchive = this.seenAfterDownload.items.resources.filter(
      ({ folderArchiveURL }) => folderArchiveURL === savedResource.href
    )
    return filesOfArchive.length > 0 ? filesOfArchive : [savedResource]
  }

  /**
   * Stores what is seen at this moment. What is saved later is left to the change that is
   * asked for then: the revision that was found of it may not be stored yet.
   */
  private storeUnstored() {
    const savedUntilNow = this.savedCount
    this.storing = this.storing.then(async () => {
      const saved = this.unstoredResources.filter(({ order }) => order <= savedUntilNow)
      const seenActivityHrefs = this.unstoredActivityHrefs
      const foundRevisions = [...this.unstoredFoundRevisions, ...getFoundRevisions(saved)]
      const isNothingToStore =
        saved.length === 0 && seenActivityHrefs.length === 0 && foundRevisions.length === 0
      if (isNothingToStore) {
        return
      }

      const foundRevisionsOfEarlierChange = this.unstoredFoundRevisions
      this.unstoredResources = this.unstoredResources.filter((r) => !saved.includes(r))
      this.unstoredActivityHrefs = []
      this.unstoredFoundRevisions = []
      try {
        await storeSeenMarking(this.pageLink, {
          items: this.seenAfterDownload.items,
          seenResources: saved.flatMap(({ seenResources }) => seenResources),
          seenActivityHrefs,
          foundRevisions,
        })
      } catch (err) {
        logger.error(err)
        this.unstoredFoundRevisions.unshift(...foundRevisionsOfEarlierChange)
        this.unstoredResources.unshift(...saved)
        this.unstoredActivityHrefs.unshift(...seenActivityHrefs)
      }
    })
  }

  // Nobody listens when the tab was closed or shows another page by now
  private async tellPage(tabId: number) {
    try {
      await chrome.tabs.sendMessage(tabId, {
        command: COMMANDS.DOWNLOAD_MARKED_AS_SEEN,
        pageLink: this.pageLink,
      } satisfies DownloadMarkedAsSeenMessage)
    } catch (err) {
      logger.debug(err)
    }
  }
}

/** For a page that does not remember what was seen, such as the video service, nothing is marked. */
export function createSeenMarker(
  { courseLink, seenAfterDownload }: TrackedDownload,
  tabId?: number
): DownloadObserver {
  if (seenAfterDownload === undefined) {
    return NO_DOWNLOAD_OBSERVER
  }
  return new SeenMarker(courseLink, seenAfterDownload, tabId)
}
