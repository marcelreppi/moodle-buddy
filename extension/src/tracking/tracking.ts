import { Activity, CourseData, ExtensionOptions, Resource } from "types"

import { getOriginalHrefsByReplacementHref, getSeenFileKeys } from "./fileHistory"
import { getMissingHrefs } from "./missingItems"

export interface PageItems<R extends Resource = Resource> {
  resources: R[]
  activities: Activity[]
}

export interface TrackingResult<R extends Resource = Resource> extends PageItems<R> {
  data: CourseData
}

/**
 * Returns the stored dates and adds those of seen files that have none yet. A file has no stored
 * date when it was scanned while the detection of updates was switched off.
 */
function getLastModifiedHeaders(
  resources: Resource[],
  stored: CourseData | undefined
): NonNullable<CourseData["lastModifiedHeaders"]> {
  const lastModifiedHeaders = { ...stored?.lastModifiedHeaders }
  for (const { href, isNew, lastModified } of resources) {
    if (!isNew) {
      lastModifiedHeaders[href] ??= lastModified
    }
  }
  return lastModifiedHeaders
}

/**
 * Marks resources and activities as new or updated by comparing them with the data stored
 * after the previous scan, and returns the data to store for this scan.
 *
 * On the first scan of a page (no stored data) nothing is marked, because the scan only
 * captures the initial state of the page.
 */
export function applyTracking<R extends Resource>(
  items: PageItems<R>,
  stored: CourseData | undefined,
  options: Pick<ExtensionOptions, "detectFileUpdates">
): TrackingResult<R> {
  const originalHrefsByReplacementHref = stored
    ? getOriginalHrefsByReplacementHref(items.resources, stored)
    : new Map<string, string>()
  const reuploadedHrefs = new Set(stored?.reuploadedResources)
  for (const [replacementHref, originalHref] of originalHrefsByReplacementHref) {
    reuploadedHrefs.delete(originalHref)
    reuploadedHrefs.add(replacementHref)
  }
  const previouslyReappearedHrefs = new Set(stored?.reappearedResources)
  const missingHrefs = new Set(stored?.missingResources)
  const seenHrefs = new Set(stored?.seenResources)
  const resources = items.resources.map((resource) => {
    if (!stored) {
      return { ...resource, isNew: false, isUpdated: false, isReappeared: false }
    }

    const isReupload = reuploadedHrefs.has(resource.href)
    const wasSeen = seenHrefs.has(resource.href)
    const wasSeenBeforeItWentMissing = missingHrefs.has(resource.href)
    const hasJustReappeared = !wasSeen && wasSeenBeforeItWentMissing
    const isReappeared =
      !isReupload && (hasJustReappeared || previouslyReappearedHrefs.has(resource.href))
    const isNew = !isReupload && !wasSeen && !wasSeenBeforeItWentMissing
    const storedDate = stored.lastModifiedHeaders?.[resource.href]
    // Moodle does not always send a date, for example while it is being maintained
    const areDatesKnown = storedDate !== undefined && resource.lastModified !== undefined
    const dateChanged =
      options.detectFileUpdates && !isNew && areDatesKnown && storedDate !== resource.lastModified
    const isUpdated = isReupload || dateChanged

    return { ...resource, isNew, isUpdated, isReappeared }
  })

  // An item that was seen while it was still listed as a resource is not new as an activity
  const seenActivityHrefs = new Set(stored?.seenActivities)
  const missingActivityHrefs = new Set(stored?.missingActivities)
  const previouslyReappearedActivityHrefs = new Set(stored?.reappearedActivities)
  const activities = items.activities.map((activity) => {
    if (!stored) {
      return { ...activity, isNew: false, isReappeared: false }
    }

    const wasSeen = seenActivityHrefs.has(activity.href) || seenHrefs.has(activity.href)
    const wasSeenBeforeItWentMissing = missingActivityHrefs.has(activity.href)
    const hasJustReappeared = !wasSeen && wasSeenBeforeItWentMissing
    const isReappeared = hasJustReappeared || previouslyReappearedActivityHrefs.has(activity.href)
    const isNew = !wasSeen && !wasSeenBeforeItWentMissing

    return { ...activity, isNew, isReappeared }
  })

  const lastModifiedHeaders = getLastModifiedHeaders(resources, stored)

  const seenResources = resources.filter((resource) => !resource.isNew)
  const seenFileKeys = getSeenFileKeys(stored, seenResources, originalHrefsByReplacementHref)
  const stillReuploadedHrefs = [...reuploadedHrefs].filter((href) => seenFileKeys?.[href])
  const reappearedHrefs = resources.filter((r) => r.isReappeared).map((r) => r.href)
  const reappearedActivityHrefs = activities.filter((a) => a.isReappeared).map((a) => a.href)
  const missingResources = getMissingHrefs({
    previouslyMissingHrefs: stored?.missingResources,
    previouslySeenHrefs: stored?.seenResources,
    visibleHrefs: resources.map((r) => r.href),
    replacedHrefs: originalHrefsByReplacementHref.values(),
  })
  const missingActivities = getMissingHrefs({
    previouslyMissingHrefs: stored?.missingActivities,
    previouslySeenHrefs: stored?.seenActivities,
    visibleHrefs: activities.map((a) => a.href),
  })
  const data: CourseData = {
    seenResources: seenResources.map((r) => r.href),
    seenFileKeys,
    reuploadedResources: stillReuploadedHrefs.length ? stillReuploadedHrefs : undefined,
    missingResources,
    reappearedResources: reappearedHrefs.length ? reappearedHrefs : undefined,
    newResources: resources.filter((r) => r.isNew).map((r) => r.href),
    seenActivities: activities.filter((a) => !a.isNew).map((a) => a.href),
    newActivities: activities.filter((a) => a.isNew).map((a) => a.href),
    missingActivities,
    reappearedActivities: reappearedActivityHrefs.length ? reappearedActivityHrefs : undefined,
    lastModifiedHeaders,
  }

  return { resources, activities, data }
}

/**
 * Adds resources to the seen list. Without `downloadedResources` all new resources are marked
 * as seen and all updated resources get their stored last-modified date refreshed. With
 * `downloadedResources` only those resources are marked as seen and refreshed.
 */
export function markResourcesAsSeen(
  stored: CourseData,
  currentResources: Resource[],
  downloadedResources?: Resource[]
): CourseData {
  const newResources = currentResources.filter((r) => r.isNew)
  const toBeMerged = downloadedResources ?? newResources

  const seenResources = new Set(stored.seenResources.concat(toBeMerged.map((r) => r.href)))
  const stillNewResources = newResources
    .filter((r) => !seenResources.has(r.href))
    .map((r) => r.href)

  let lastModifiedHeaders = stored.lastModifiedHeaders
  if (lastModifiedHeaders) {
    const toBeRefreshed = downloadedResources
      ? toBeMerged
      : [...toBeMerged, ...currentResources.filter((r) => r.isUpdated)]

    lastModifiedHeaders = { ...lastModifiedHeaders }
    for (const resource of toBeRefreshed) {
      lastModifiedHeaders[resource.href] = resource.lastModified
    }
  }

  const acknowledgedResources = downloadedResources ?? currentResources
  const acknowledgedHrefs = new Set(acknowledgedResources.map((r) => r.href))
  const unacknowledgedReuploadedHrefs = stored.reuploadedResources?.filter(
    (href) => !acknowledgedHrefs.has(href)
  )
  const unacknowledgedReappearedHrefs = stored.reappearedResources?.filter(
    (href) => !acknowledgedHrefs.has(href)
  )
  return {
    ...stored,
    reappearedResources: unacknowledgedReappearedHrefs?.length
      ? unacknowledgedReappearedHrefs
      : undefined,
    seenFileKeys: getSeenFileKeys(
      stored,
      currentResources.filter((r) => seenResources.has(r.href))
    ),
    reuploadedResources: unacknowledgedReuploadedHrefs?.length
      ? unacknowledgedReuploadedHrefs
      : undefined,
    seenResources: [...seenResources],
    newResources: stillNewResources,
    lastModifiedHeaders,
  }
}

/** Marks all new and reappeared activities as seen. */
export function markActivitiesAsSeen(stored: CourseData): CourseData {
  return {
    ...stored,
    seenActivities: Array.from(new Set(stored.seenActivities.concat(stored.newActivities))),
    newActivities: [],
    reappearedActivities: undefined,
  }
}

export function hasUpdate(item: Resource): boolean {
  return item.isNew || item.isUpdated || item.isReappeared === true
}

export function countUpdates(items: PageItems): number {
  return [...items.resources, ...items.activities].filter(hasUpdate).length
}
