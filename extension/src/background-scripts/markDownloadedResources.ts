import pLimit from "p-limit"
import { storeUpdateCountOfPage } from "@shared/updateCounts"
import { chromePageStorage } from "../tracking/pageStorage"
import { hasUpdate, markResourcesAsSeen } from "../tracking/tracking"
import type { Resource } from "types"

// Downloads of different courses share one storage entry.
const oneAtATime = pLimit(1)

export function markDownloadedResources(link: string, listed: Resource[], saved: Resource[]) {
  return oneAtATime(async () => {
    const stored = await chromePageStorage.getPageData(link)
    if (!stored) return []

    const savedByHref = new Map(saved.map((file) => [file.href, file]))
    const downloaded = listed.flatMap((file) => {
      const match = savedByHref.get(file.href)
      if (match) return [match]
      if (file.folderArchiveURL && savedByHref.has(file.folderArchiveURL)) {
        return [file]
      }
      return []
    })
    const data = markResourcesAsSeen(stored, listed, downloaded)
    await chromePageStorage.setPageData(link, data)

    const savedHrefs = new Set(downloaded.map((file) => file.href))
    const remaining = listed.filter((file) => hasUpdate(file) && !savedHrefs.has(file.href))
    const activities = data.newActivities.length + (data.reappearedActivities?.length ?? 0)
    await storeUpdateCountOfPage(link, remaining.length + activities)
    return [...savedHrefs]
  })
}
