import { CourseData, ExtensionOptions, PageItems, Resource } from "types"

import { getOriginalHrefsByReplacementHref, getSeenFileKeys } from "./fileHistory"
import { getMissingHrefs } from "./missingItems"

export interface TrackingResult<R extends Resource = Resource> extends PageItems<R> {
  data: CourseData
}

function getNonEmptyHrefs(hrefs: string[] | undefined): string[] | undefined {
  return hrefs?.length ? hrefs : undefined
}

// The form in which servers send the date of a file, e.g. "Tue, 02 Jun 2026 08:00:00 GMT"
const HTTP_DATE = /^[A-Za-z]{3}, \d{1,2} [A-Za-z]{3} \d{4} \d{2}:\d{2}:\d{2} GMT$/

function getTimeOfRevision(lastModified: string): number | undefined {
  return HTTP_DATE.test(lastModified) ? Date.parse(lastModified) : undefined
}

/**
 * Tells whether a file was changed after the revision that was seen. Dates in another form
 * cannot be put in order, so they count as a later revision when they differ.
 */
function isLaterRevision(lastModified: string, seenLastModified: string): boolean {
  const time = getTimeOfRevision(lastModified)
  const seenTime = getTimeOfRevision(seenLastModified)
  if (time === undefined || seenTime === undefined) {
    return lastModified !== seenLastModified
  }
  return time > seenTime
}

function isEarlierRevision(lastModified: string | undefined, seenLastModified: string | undefined) {
  const time = lastModified && getTimeOfRevision(lastModified)
  const seenTime = seenLastModified && getTimeOfRevision(seenLastModified)
  return typeof time === "number" && typeof seenTime === "number" && time < seenTime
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
    const hasLaterDate =
      storedDate !== undefined &&
      resource.lastModified !== undefined &&
      isLaterRevision(resource.lastModified, storedDate)
    const dateChanged = options.detectFileUpdates && !isNew && hasLaterDate
    // A file that is back counts as reappeared only, whatever happened to it in the meantime
    const isUpdated = isReupload || (dateChanged && !isReappeared)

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
    reuploadedResources: getNonEmptyHrefs(stillReuploadedHrefs),
    missingResources,
    reappearedResources: getNonEmptyHrefs(reappearedHrefs),
    newResources: resources.filter((r) => r.isNew).map((r) => r.href),
    seenActivities: activities.filter((a) => !a.isNew).map((a) => a.href),
    newActivities: activities.filter((a) => a.isNew).map((a) => a.href),
    missingActivities,
    reappearedActivities: getNonEmptyHrefs(reappearedActivityHrefs),
    lastModifiedHeaders,
  }

  return { resources, activities, data }
}

/**
 * Adds resources to the seen list. Without `downloadedResources` all new resources are marked
 * as seen and all updated and reappeared resources get their stored last-modified date
 * refreshed. With `downloadedResources` only those resources are marked as seen and refreshed.
 */
export function markResourcesAsSeen(
  stored: CourseData,
  currentResources: Resource[],
  downloadedResources?: Resource[]
): CourseData {
  const newResources = currentResources.filter((r) => r.isNew)
  const toBeMerged = downloadedResources ?? newResources

  const seenResources = new Set(stored.seenResources.concat(toBeMerged.map((r) => r.href)))
  const knownNewHrefs = new Set(stored.newResources.concat(newResources.map((r) => r.href)))
  const stillNewResources = [...knownNewHrefs].filter((href) => !seenResources.has(href))

  let lastModifiedHeaders = stored.lastModifiedHeaders
  if (lastModifiedHeaders) {
    const toBeRefreshed = downloadedResources
      ? toBeMerged
      : [...toBeMerged, ...currentResources.filter((r) => r.isUpdated || r.isReappeared)]

    lastModifiedHeaders = { ...lastModifiedHeaders }
    for (const { href, lastModified } of toBeRefreshed) {
      // Another page can have seen a later revision while this one was downloaded
      if (!isEarlierRevision(lastModified, lastModifiedHeaders[href])) {
        lastModifiedHeaders[href] = lastModified
      }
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
    reappearedResources: getNonEmptyHrefs(unacknowledgedReappearedHrefs),
    seenFileKeys: getSeenFileKeys(
      stored,
      currentResources.filter((r) => seenResources.has(r.href))
    ),
    reuploadedResources: getNonEmptyHrefs(unacknowledgedReuploadedHrefs),
    seenResources: [...seenResources],
    newResources: stillNewResources,
    lastModifiedHeaders,
  }
}

/** Marks the given activities as seen, or all new and reappeared ones when none are given. */
export function markActivitiesAsSeen(stored: CourseData, hrefs?: string[]): CourseData {
  if (hrefs === undefined) {
    return {
      ...stored,
      seenActivities: Array.from(new Set(stored.seenActivities.concat(stored.newActivities))),
      newActivities: [],
      reappearedActivities: undefined,
    }
  }

  const seenHrefs = new Set(hrefs)
  const stillReappearedHrefs = stored.reappearedActivities?.filter((href) => !seenHrefs.has(href))
  return {
    ...stored,
    seenActivities: Array.from(new Set(stored.seenActivities.concat(hrefs))),
    newActivities: stored.newActivities.filter((href) => !seenHrefs.has(href)),
    reappearedActivities: getNonEmptyHrefs(stillReappearedHrefs),
  }
}

/** What a scan found on a page, before it is compared with what was seen earlier. */
export interface PageScan {
  items: PageItems
  /** Files whose date could not be looked up in this scan. */
  hrefsWithUnknownDate: string[]
  detectFileUpdates: boolean
}

/**
 * Version 1.59 listed a folder on the course page as its ZIP file. It did not list files in
 * closed subfolders, but they were part of that ZIP file. So the files in subfolders are not
 * new for a student who has seen it.
 */
function addFilesSeenAsFolderArchive(stored: CourseData, resources: Resource[]): CourseData {
  const seenHrefs = new Set(stored.seenResources)
  const filesSeenAsFolderArchive = resources.filter(({ subfolders, folderArchiveURL }) => {
    const wasFolderArchiveSeen = folderArchiveURL !== undefined && seenHrefs.has(folderArchiveURL)
    return wasFolderArchiveSeen && subfolders !== undefined
  })
  if (filesSeenAsFolderArchive.length === 0) {
    return stored
  }

  return markResourcesAsSeen(stored, [], filesSeenAsFolderArchive)
}

/** Compares a scan with the data that is stored for its page at this moment. */
export function trackScan(stored: CourseData | undefined, scan: PageScan): TrackingResult {
  // A file whose date could not be looked up this time is not reported as updated: it keeps
  // the date that is known from earlier scans.
  const hrefsWithUnknownDate = new Set(scan.hrefsWithUnknownDate)
  const resources = scan.items.resources.map((resource) => {
    if (!hrefsWithUnknownDate.has(resource.href)) {
      return resource
    }
    return { ...resource, lastModified: stored?.lastModifiedHeaders?.[resource.href] }
  })

  const knownPageData = stored && addFilesSeenAsFolderArchive(stored, resources)
  return applyTracking({ resources, activities: scan.items.activities }, knownPageData, scan)
}

/** What a student has seen of a page, by downloading it or by saying so. */
export interface SeenMarking {
  /** What the page listed when the student saw it. */
  items: PageItems
  /** Missing when every listed resource was seen. They carry the date of the saved revision. */
  seenResources?: Resource[]
  /** Missing when every new and reappeared activity was seen. */
  seenActivityHrefs?: string[]
  detectFileUpdates: boolean
}

export interface TrackedSeenMarking {
  data: CourseData
  /** How many of the updates that were announced before are seen now. */
  clearedUpdateCount: number
}

/** Applies a marking to the data that is stored at this moment. */
export function trackSeenMarking(stored: CourseData, marking: SeenMarking): TrackedSeenMarking {
  const { items, seenResources, seenActivityHrefs } = marking
  // A saved file is seen, also when the page did not list it at that moment
  const listedHrefs = new Set(items.resources.map((resource) => resource.href))
  const unlistedResources = seenResources?.filter(({ href }) => !listedHrefs.has(href)) ?? []
  const listed = { ...items, resources: [...items.resources, ...unlistedResources] }

  let data = stored
  // Nothing to do, and the list of a download can be older than the stored one
  const marksResources = seenResources === undefined || seenResources.length > 0
  if (marksResources) {
    data = markResourcesAsSeen(data, listed.resources, seenResources)
  }
  const marksActivities = seenActivityHrefs === undefined || seenActivityHrefs.length > 0
  if (marksActivities) {
    data = markActivitiesAsSeen(data, seenActivityHrefs)
  }

  const countAnnounced = (pageData: CourseData) =>
    countUpdates(applyTracking(listed, pageData, marking))
  return { data, clearedUpdateCount: countAnnounced(stored) - countAnnounced(data) }
}

export function hasUpdate(item: Resource): boolean {
  return item.isNew || item.isUpdated || item.isReappeared === true
}

export function countUpdates(items: PageItems): number {
  return [...items.resources, ...items.activities].filter(hasUpdate).length
}
