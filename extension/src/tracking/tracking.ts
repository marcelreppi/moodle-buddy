import { CourseData, ExtensionOptions, PageItems, Resource } from "types"

import { getOriginalHrefsByReplacementHref, getSeenFileKeys } from "./fileHistory"
import { getMissingHrefs } from "./missingItems"

export interface TrackingResult<R extends Resource = Resource> extends PageItems<R> {
  data: CourseData
}

function getNonEmptyHrefs(hrefs: string[] | undefined): string[] | undefined {
  return hrefs?.length ? hrefs : undefined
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
  const updatedRevisions: Record<string, string> = {}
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
    const { lastModified } = resource
    const storedDate = stored.lastModifiedHeaders?.[resource.href]
    // Moodle does not always send a date, for example while it is being maintained
    const hasOtherDate =
      storedDate !== undefined && lastModified !== undefined && storedDate !== lastModified
    // A file that is back counts as reappeared only, whatever happened to it in the meantime
    const hasOtherRevision = options.detectFileUpdates && !isNew && !isReappeared && hasOtherDate
    if (hasOtherRevision && lastModified !== undefined) {
      updatedRevisions[resource.href] = lastModified
    }

    return { ...resource, isNew, isUpdated: isReupload || hasOtherRevision, isReappeared }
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
    updatedRevisions,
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
  // The stored list and not the given one, which can be older than the last scan
  const stillNewResources = stored.newResources.filter((href) => !seenResources.has(href))

  let lastModifiedHeaders = stored.lastModifiedHeaders
  if (lastModifiedHeaders) {
    const toBeRefreshed = downloadedResources
      ? toBeMerged
      : [...toBeMerged, ...currentResources.filter((r) => r.isUpdated || r.isReappeared)]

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
  // A revision that a scan found after the acknowledged one is still to be seen
  const stillUpdatedRevisions =
    stored.updatedRevisions &&
    Object.entries(stored.updatedRevisions).filter(([href, lastModified]) => {
      return !acknowledgedResources.some((r) => r.href === href && r.lastModified === lastModified)
    })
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
    updatedRevisions: stillUpdatedRevisions && Object.fromEntries(stillUpdatedRevisions),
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
  /** Missing for a marking that is stored at once and not when a download has ended. */
  revisionsAtStart?: StoredRevisions
}

/** The revisions of the files of a page that are stored as seen and as still to be seen. */
export type StoredRevisions = Pick<CourseData, "lastModifiedHeaders" | "updatedRevisions">

/**
 * Leaves out the files that were seen in another revision since the download started. That
 * revision stays the seen one, because nothing tells which of the two is the later one.
 */
function getResourcesSeenSinceStart(
  stored: CourseData,
  { seenResources, revisionsAtStart }: SeenMarking
): Resource[] | undefined {
  if (revisionsAtStart === undefined) {
    return seenResources
  }
  return seenResources?.filter(
    ({ href }) =>
      stored.lastModifiedHeaders?.[href] === revisionsAtStart.lastModifiedHeaders?.[href]
  )
}

/**
 * A saved file is the revision that was announced when the download started, or a later one.
 * Only a revision that a scan found since then is still to be seen.
 */
function getRevisionsUpdatedSinceStart(
  data: CourseData,
  seenResources: Resource[],
  revisionsAtStart: StoredRevisions
): CourseData["updatedRevisions"] {
  if (data.updatedRevisions === undefined) {
    return undefined
  }

  const seenHrefs = new Set(seenResources.map((resource) => resource.href))
  const stillUpdatedRevisions = Object.entries(data.updatedRevisions).filter(
    ([href, lastModified]) =>
      !seenHrefs.has(href) || revisionsAtStart.updatedRevisions?.[href] !== lastModified
  )
  return Object.fromEntries(stillUpdatedRevisions)
}

/** Applies a marking to the data that is stored at this moment. */
export function trackSeenMarking(stored: CourseData, marking: SeenMarking): CourseData {
  const { items, seenActivityHrefs, revisionsAtStart } = marking
  const seenResources = getResourcesSeenSinceStart(stored, marking)
  // A saved file is seen, also when the page did not list it at that moment
  const listedHrefs = new Set(items.resources.map((resource) => resource.href))
  const unlistedResources = seenResources?.filter(({ href }) => !listedHrefs.has(href)) ?? []

  let data = stored
  // Nothing to do, and the list of a download can be older than the stored one
  const marksResources = seenResources === undefined || seenResources.length > 0
  if (marksResources) {
    const listedResources = [...items.resources, ...unlistedResources]
    data = markResourcesAsSeen(data, listedResources, seenResources)
  }
  if (seenResources !== undefined && revisionsAtStart !== undefined) {
    const updatedRevisions = getRevisionsUpdatedSinceStart(data, seenResources, revisionsAtStart)
    data = { ...data, updatedRevisions }
  }
  const marksActivities = seenActivityHrefs === undefined || seenActivityHrefs.length > 0
  if (marksActivities) {
    data = markActivitiesAsSeen(data, seenActivityHrefs)
  }
  return data
}

/**
 * Shows the items of a page as they are announced by what is stored, without comparing dates:
 * which revisions are still to be seen was stored by the last scan.
 */
export function showStoredUpdates<R extends Resource>(
  items: PageItems<R>,
  stored: CourseData | undefined
): PageItems<R> {
  const { resources, activities } = applyTracking(items, stored, { detectFileUpdates: false })
  const updatedHrefs = new Set(Object.keys(stored?.updatedRevisions ?? {}))
  const shownResources = resources.map((resource) => {
    const isUpdated = resource.isUpdated || updatedHrefs.has(resource.href)
    return { ...resource, isUpdated }
  })
  return { resources: shownResources, activities }
}

/**
 * Counts what the last scan of a page announced and what is not seen since. Returns nothing
 * for data of a version that did not store which revisions are still to be seen.
 */
export function countStoredUpdates(stored: CourseData): number | undefined {
  if (stored.updatedRevisions === undefined) {
    return undefined
  }

  const resourceHrefs = new Set([
    ...stored.newResources,
    ...(stored.reappearedResources ?? []),
    ...(stored.reuploadedResources ?? []),
    ...Object.keys(stored.updatedRevisions),
  ])
  const activityHrefs = new Set([...stored.newActivities, ...(stored.reappearedActivities ?? [])])
  return resourceHrefs.size + activityHrefs.size
}

export function hasUpdate(item: Resource): boolean {
  return item.isNew || item.isUpdated || item.isReappeared === true
}

export function countUpdates(items: PageItems): number {
  return [...items.resources, ...items.activities].filter(hasUpdate).length
}
