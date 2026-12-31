import type { Resource } from "@types"

export function isFile(resource: Resource) {
  return ["file", "pluginfile", "url"].includes(resource.type)
}

export function isVideoServiceVideo(resource: Resource) {
  return resource.type === "videoservice"
}

export function isFolder(resource: Resource) {
  return resource.type === "folder"
}

export function isActivity(resource: Resource) {
  return resource.type === "activity"
}

export function clearUpdates(resources: Resource[], savedHrefs?: string[]) {
  const saved = savedHrefs && new Set(savedHrefs)
  for (const resource of resources) {
    if (saved && !saved.has(resource.href)) continue
    resource.isNew = false
    resource.isUpdated = false
    resource.isReappeared = false
  }
}
