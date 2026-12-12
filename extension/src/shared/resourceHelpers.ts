import { Resource } from "@types"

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

export function setResourceSelected(resources: Resource[], href: string, value: boolean) {
  const resource = resources.find((r) => r.href === href)
  if (resource) {
    resource.selected = value
  }
}

/**
 * Checks a name against the search text of the popup. The text is a case-insensitive regular
 * expression. Text that is not a valid expression, such as a single "(", is searched as it is.
 */
export function matchesSearch(name: string, searchText: string): boolean {
  try {
    return new RegExp(searchText, "i").test(name)
  } catch {
    return name.toLowerCase().includes(searchText.toLowerCase())
  }
}
