import {
  DownloadMarkedAsSeenMessage,
  DownloadMessage,
  PageItems,
  Resource,
  SeenAfterDownload,
  SeenResource,
} from "types"
import { COMMANDS } from "@shared/constants"
import logger from "@shared/logger"
import type { SeenMarking } from "../tracking/tracking"
import { DownloadObserver, NO_DOWNLOAD_OBSERVER } from "./downloadObserver"
import { storeSeenMarking } from "./trackingStore"

type TrackedDownload = Pick<DownloadMessage, "courseLink" | "seenAfterDownload">

/**
 * Marks what a download saves as seen on the page it was started from. Done in the background
 * script and not in the page, because the page can be closed long before the last file is saved.
 *
 * Every resource is stored as soon as it is saved, so that it stays seen when the browser stops
 * the background script before the download has ended.
 */
class SeenMarker implements DownloadObserver {
  private unstoredResources: Resource[] = []
  private readonly storedResources: SeenResource[] = []
  private storing: Promise<void> = Promise.resolve()
  // What the page listed at the start, with the dates of the revisions that were saved since
  private items: PageItems
  private readonly seenActivityHrefs: string[]

  constructor(
    private readonly pageLink: string,
    { items, seenActivityHrefs }: SeenAfterDownload,
    private readonly tabId?: number
  ) {
    this.items = items
    this.seenActivityHrefs = seenActivityHrefs
  }

  onStart() {
    const { seenActivityHrefs } = this
    if (seenActivityHrefs.length > 0) {
      this.storeNext(() => this.store({ seenResources: [], seenActivityHrefs }))
    }
  }

  onResourceSaved(resource: Resource) {
    this.setDateOfSavedRevision(resource)
    this.unstoredResources.push(...this.getListedResourcesOf(resource))
    this.storeNext(() => this.storeUnstoredResources())
  }

  async onEnd() {
    await this.storing
    if (this.tabId !== undefined) {
      await this.tellPage(this.tabId)
    }
  }

  private setDateOfSavedRevision({ href, lastModified }: Resource) {
    const resources = this.items.resources.map((listedResource) => {
      if (listedResource.href !== href) {
        return listedResource
      }
      return { ...listedResource, lastModified }
    })
    this.items = { ...this.items, resources }
  }

  /**
   * The files of a folder are listed one by one, also when they are saved as its ZIP file. They
   * keep the date they are listed with, because the ZIP file has a date of its own.
   */
  private getListedResourcesOf({ href }: Resource): Resource[] {
    return this.items.resources.filter(
      (listedResource) => listedResource.href === href || listedResource.folderArchiveURL === href
    )
  }

  private storeNext(store: () => Promise<void>) {
    this.storing = this.storing.then(store).catch((err) => logger.error(err))
  }

  // Resources that were saved while the previous ones were stored go into one change
  private async storeUnstoredResources() {
    const seenResources = this.unstoredResources
    if (seenResources.length === 0) {
      return
    }

    this.unstoredResources = []
    await this.store({ seenResources, seenActivityHrefs: [] })
    this.storedResources.push(
      ...seenResources.map(({ href, lastModified }) => ({ href, lastModified }))
    )
  }

  private async store(seen: Omit<SeenMarking, "items">) {
    await storeSeenMarking(this.pageLink, { ...seen, items: this.items })
  }

  // Nobody listens when the tab was closed or shows another page by now
  private async tellPage(tabId: number) {
    try {
      await chrome.tabs.sendMessage(tabId, {
        command: COMMANDS.DOWNLOAD_MARKED_AS_SEEN,
        pageLink: this.pageLink,
        seenResources: this.storedResources,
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
