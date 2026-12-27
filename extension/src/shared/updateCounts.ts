import type { ExtensionStorage, UpdateCountByCourseLink } from "@types"

function getTotalUpdateCount(updateCounts: UpdateCountByCourseLink): number {
  return Object.values(updateCounts).reduce((total, updateCount) => total + updateCount, 0)
}

/** Stores the updates of all watched courses and returns their total. */
export async function storeUpdateCounts(updateCounts: UpdateCountByCourseLink): Promise<number> {
  const nUpdates = getTotalUpdateCount(updateCounts)
  await chrome.storage.local.set({
    nUpdates,
    nUpdatesByCourseLink: updateCounts,
  } satisfies Partial<ExtensionStorage>)
  return nUpdates
}

/** Sections, activities, folders and courses that are not watched have no share in the total. */
export async function storeUpdateCountOfPage(pageLink: string, updateCount: number): Promise<void> {
  const { nUpdatesByCourseLink = {} } = (await chrome.storage.local.get(
    "nUpdatesByCourseLink"
  )) as Partial<ExtensionStorage>

  const isWatchedCourse = pageLink in nUpdatesByCourseLink
  const hasChanged = nUpdatesByCourseLink[pageLink] !== updateCount
  if (isWatchedCourse && hasChanged) {
    await storeUpdateCounts({ ...nUpdatesByCourseLink, [pageLink]: updateCount })
  }
}
