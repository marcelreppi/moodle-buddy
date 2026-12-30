import type { Resource } from "types"
import { isFile, isFolder, isVideoServiceVideo } from "@shared/resourceHelpers"

export interface ResourceGroup {
  name: string
  resources: Resource[]
}

const FILES_GROUP_NAME = "Files"
const FOLDERS_GROUP_NAME = "Folders"

export function getVisibleResourceGroups(resources: Resource[]): ResourceGroup[] {
  const files = resources.filter((resource) => isFile(resource) || isVideoServiceVideo(resource))
  const folders = resources.filter(isFolder)
  const groups = [
    { name: FILES_GROUP_NAME, resources: files },
    { name: FOLDERS_GROUP_NAME, resources: folders },
  ]
  return groups.filter((group) => group.resources.length > 0)
}
