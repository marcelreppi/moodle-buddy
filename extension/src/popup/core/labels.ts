import { Resource } from "@types"
import { isFolder, isVideoServiceVideo } from "@shared/resourceHelpers"
import { pluralize } from "./progress"

const LIST_SEPARATOR = " and "

/** "12 files and 3 folders", for buttons and summaries. */
export function describeResources(resources: Resource[]): string {
  const folderCount = resources.filter(isFolder).length
  const videoCount = resources.filter(isVideoServiceVideo).length
  const fileCount = resources.length - folderCount - videoCount

  const parts: string[] = []
  if (fileCount > 0) parts.push(pluralize(fileCount, "file"))
  if (videoCount > 0) parts.push(pluralize(videoCount, "video"))
  if (folderCount > 0) parts.push(pluralize(folderCount, "folder"))

  if (parts.length === 0) return pluralize(0, "file")
  return parts.join(LIST_SEPARATOR)
}

export function getUpdateLabel(resource: Resource): string {
  if (resource.isNew) return "New"
  if (resource.isUpdated) return "Updated"
  return ""
}
