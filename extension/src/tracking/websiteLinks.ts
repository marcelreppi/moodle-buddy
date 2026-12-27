import type { Activity, CourseData } from "types"

const WEBSITE_LINK_ACTIVITY_TYPE = "url"

function isWebsiteLink(activity: Activity): boolean {
  return activity.activityType === WEBSITE_LINK_ACTIVITY_TYPE
}

/**
 * Returns the website links that cannot be compared with the stored data. Version 1.59 did not
 * list links to websites on Moodle 3 and listed them as files on Moodle 4. A page it stored
 * without any of the current links says nothing about them, so they must not be shown as new.
 */
export function getHrefsOfUntrackedWebsiteLinks(
  activities: Activity[],
  stored: CourseData | undefined
): Set<string> {
  if (!stored || stored.tracksWebsiteLinks) {
    return new Set()
  }

  const websiteLinkHrefs = activities.filter(isWebsiteLink).map((activity) => activity.href)
  const storedHrefs = new Set([...stored.seenResources, ...stored.newResources])
  const wereListedAsFiles = websiteLinkHrefs.some((href) => storedHrefs.has(href))
  return new Set(wereListedAsFiles ? [] : websiteLinkHrefs)
}
