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
  const unseenRevisions: Record<string, string> = {}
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
    const seenDate = stored.lastModifiedHeaders?.[resource.href]
    // Moodle does not always send a date, for example while it is being maintained
    const hasOtherDate = seenDate !== undefined && seenDate !== lastModified
    const hasUnseenRevision =
      options.detectFileUpdates && lastModified !== undefined && (isNew || hasOtherDate)
    if (hasUnseenRevision) {
      unseenRevisions[resource.href] = lastModified
    }
    // A file that is new or back is announced as that, whatever its revision is
    const isUpdated = isReupload || (hasUnseenRevision && !isNew && !isReappeared)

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
    unseenRevisions,
  }

  return { resources, activities, data }
}

/**
 * Marks resources as seen in the revision they are given in: the downloaded ones, or without
 * them every resource that the page lists. A resource of which nothing is to be seen is left
 * as it is, so that a download that ends late does not bring back an earlier revision.
 *
 * A downloaded resource without a date loses the date it was seen with, because nothing tells
 * which revision was saved. The next scan takes the date it finds for the one that was seen.
 */
export function markResourcesAsSeen(
  stored: CourseData,
  currentResources: Resource[],
  downloadedResources?: Resource[]
): CourseData {
  const seenHrefs = new Set(stored.seenResources)
  const knownHrefs = new Set([...stored.seenResources, ...stored.newResources])
  const reappearedHrefs = new Set(stored.reappearedResources)
  const reuploadedHrefs = new Set(stored.reuploadedResources)
  const unseenRevisions = { ...stored.unseenRevisions }
  const lastModifiedHeaders = stored.lastModifiedHeaders && { ...stored.lastModifiedHeaders }

  for (const { href, lastModified } of downloadedResources ?? currentResources) {
    const hasSomethingToBeSeen =
      !seenHrefs.has(href) ||
      reappearedHrefs.has(href) ||
      reuploadedHrefs.has(href) ||
      href in unseenRevisions
    const isSavedWithoutDate = downloadedResources !== undefined && lastModified === undefined
    if (!hasSomethingToBeSeen && !isSavedWithoutDate) {
      continue
    }

    seenHrefs.add(href)
    reappearedHrefs.delete(href)
    reuploadedHrefs.delete(href)
    if (lastModifiedHeaders) {
      lastModifiedHeaders[href] = lastModified
    }
    // Another revision than the latest that was found on Moodle leaves that one to be seen
    const isLatestRevision = lastModified === undefined || unseenRevisions[href] === lastModified
    if (isLatestRevision) {
      delete unseenRevisions[href]
    }
  }

  return {
    ...stored,
    reappearedResources: getNonEmptyHrefs([...reappearedHrefs]),
    seenFileKeys: getSeenFileKeys(
      stored,
      currentResources.filter((r) => seenHrefs.has(r.href))
    ),
    reuploadedResources: getNonEmptyHrefs([...reuploadedHrefs]),
    // The stored lists tell what the last scan listed, and how often. The given list can be
    // older than that scan.
    seenResources: [
      ...stored.seenResources,
      ...stored.newResources.filter((href) => seenHrefs.has(href)),
      ...[...seenHrefs].filter((href) => !knownHrefs.has(href)),
    ],
    newResources: stored.newResources.filter((href) => !seenHrefs.has(href)),
    lastModifiedHeaders,
    unseenRevisions: stored.unseenRevisions && unseenRevisions,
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
  // A file whose date could not be looked up this time keeps what earlier scans found out
  const hrefsWithUnknownDate = new Set(scan.hrefsWithUnknownDate)
  const resources = scan.items.resources.map((resource) => {
    if (!hrefsWithUnknownDate.has(resource.href)) {
      return resource
    }
    const { href } = resource
    const knownDate = stored?.unseenRevisions?.[href] ?? stored?.lastModifiedHeaders?.[href]
    return { ...resource, lastModified: knownDate }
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
  /** The revisions that the downloader found and that are not stored yet, in their order. */
  foundRevisions?: FoundRevision[]
}

/** A revision of a file that the downloader found on Moodle and that is stored later. */
export interface FoundRevision {
  href: string
  lastModified: string
  /**
   * What was stored as the revision to be seen when it was found, and null for none. Given for
   * a revision that could not be stored at that moment: it is left out when another revision
   * was found since then. Missing for a revision that is stored whatever was found.
   */
  unseenRevisionBefore?: string | null
}

function trackFoundRevisions(stored: CourseData, foundRevisions: FoundRevision[]): CourseData {
  let data = stored
  for (const { href, lastModified, unseenRevisionBefore } of foundRevisions) {
    const unseenRevision = data.unseenRevisions?.[href] ?? null
    const isLatest = unseenRevisionBefore === undefined || unseenRevisionBefore === unseenRevision
    if (isLatest) {
      data = trackFoundRevision(data, href, lastModified)
    }
  }
  return data
}

/** Applies a marking to the data that is stored at this moment. */
export function trackSeenMarking(stored: CourseData, marking: SeenMarking): CourseData {
  const { items, seenResources, seenActivityHrefs } = marking
  // A saved file is seen, also when the page did not list it at that moment
  const listedHrefs = new Set(items.resources.map((resource) => resource.href))
  const unlistedResources = seenResources?.filter(({ href }) => !listedHrefs.has(href)) ?? []

  let data = trackFoundRevisions(stored, marking.foundRevisions ?? [])
  // Nothing to do, and the list of a download can be older than the stored one
  const marksResources = seenResources === undefined || seenResources.length > 0
  if (marksResources) {
    const listedResources = [...items.resources, ...unlistedResources]
    data = markResourcesAsSeen(data, listedResources, seenResources)
  }
  const marksActivities = seenActivityHrefs === undefined || seenActivityHrefs.length > 0
  if (marksActivities) {
    data = markActivitiesAsSeen(data, seenActivityHrefs)
  }
  return data
}

/**
 * Stores the revision of a file that was found on Moodle outside of a scan, by the request
 * that precedes its download. It is to be seen unless it is the revision that was seen.
 */
export function trackFoundRevision(
  stored: CourseData,
  href: string,
  lastModified: string
): CourseData {
  const isSeen = stored.seenResources.includes(href)
  if (!isSeen && !stored.newResources.includes(href)) {
    return stored
  }

  const seenDate = stored.lastModifiedHeaders?.[href]
  if (isSeen && seenDate === undefined) {
    // The first date that is known of a seen file is taken for the one that was seen
    return {
      ...stored,
      lastModifiedHeaders: { ...stored.lastModifiedHeaders, [href]: lastModified },
    }
  }

  const unseenRevisions = { ...stored.unseenRevisions, [href]: lastModified }
  if (isSeen && seenDate === lastModified) {
    delete unseenRevisions[href]
  }
  return { ...stored, unseenRevisions }
}

type UpdateFlags = Pick<Resource, "isNew" | "isUpdated" | "isReappeared">

/** Tells how the items of a page are announced by what is stored, without comparing anything. */
function getStoredUpdateFlags(stored: CourseData | undefined) {
  const newHrefs = new Set(stored?.newResources)
  const reappearedHrefs = new Set(stored?.reappearedResources)
  const reuploadedHrefs = new Set(stored?.reuploadedResources)
  const unseenRevisions = stored?.unseenRevisions ?? {}
  const newActivityHrefs = new Set(stored?.newActivities)
  const reappearedActivityHrefs = new Set(stored?.reappearedActivities)
  return {
    ofResource(href: string): UpdateFlags {
      const isNew = newHrefs.has(href)
      const isReappeared = reappearedHrefs.has(href)
      const hasUnseenRevision = href in unseenRevisions && !isNew && !isReappeared
      return { isNew, isReappeared, isUpdated: reuploadedHrefs.has(href) || hasUnseenRevision }
    },
    ofActivity(href: string): UpdateFlags {
      const isReappeared = reappearedActivityHrefs.has(href)
      return { isNew: newActivityHrefs.has(href), isReappeared, isUpdated: false }
    },
  }
}

/**
 * Shows the items of a page as they are announced by what is stored now. A file carries the
 * revision that is to be seen, so that marking it as seen means that revision.
 */
export function showStoredUpdates<R extends Resource>(
  items: PageItems<R>,
  stored: CourseData | undefined
): PageItems<R> {
  const flags = getStoredUpdateFlags(stored)
  return {
    resources: items.resources.map((r) => ({
      ...r,
      ...flags.ofResource(r.href),
      lastModified: stored?.unseenRevisions?.[r.href] ?? r.lastModified,
    })),
    activities: items.activities.map((a) => ({ ...a, ...flags.ofActivity(a.href) })),
  }
}

/**
 * Counts the updates among the items that the last scan of a page listed, one for every time
 * an item is listed: the seen and the new items are what was listed. Returns nothing for data
 * of a version that did not store the revisions that are to be seen.
 */
export function countStoredUpdates(stored: CourseData): number | undefined {
  if (stored.unseenRevisions === undefined) {
    return undefined
  }

  const flags = getStoredUpdateFlags(stored)
  const updates = [
    ...stored.seenResources.map((href) => flags.ofResource(href)),
    ...stored.newResources.map((href) => flags.ofResource(href)),
    ...stored.seenActivities.map((href) => flags.ofActivity(href)),
    ...stored.newActivities.map((href) => flags.ofActivity(href)),
  ]
  return updates.filter(hasUpdate).length
}

export function hasUpdate(item: UpdateFlags): boolean {
  return item.isNew || item.isUpdated || item.isReappeared === true
}

export function countUpdates(items: PageItems): number {
  return [...items.resources, ...items.activities].filter(hasUpdate).length
}
