import type { Resource } from "types"

/** Follows what becomes of the resources of a download. */
export interface DownloadObserver {
  onStart(): void
  /** Called when the request that precedes the download of a file has told its date. */
  onRevisionFound(resource: Resource, lastModified: string): void
  /**
   * Called once per resource when nothing of it is left to save: all of its files are saved, or
   * it has none, like an empty folder or a link to a website. Never called for a resource of
   * which a file failed or was cancelled. The resource carries the date of the saved revision.
   */
  onResourceSaved(resource: Resource): void
  /** The popup learns about the end of the download only after this has finished. */
  onEnd(): Promise<void>
}

export const NO_DOWNLOAD_OBSERVER: DownloadObserver = {
  onStart() {},
  onRevisionFound() {},
  onResourceSaved() {},
  async onEnd() {},
}
