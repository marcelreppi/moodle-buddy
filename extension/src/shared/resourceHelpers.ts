import { Resource } from "@types"
import { FileType, getSearchTermsOfFileType } from "./fileTypes"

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

function matchesName(name: string, searchText: string): boolean {
  try {
    return new RegExp(searchText, "i").test(name)
  } catch {
    return name.toLowerCase().includes(searchText.toLowerCase())
  }
}

// Students write a type as "pdf", ".pdf" or "*.pdf"
const EXTENSION_PREFIX = /^\*?\./

/**
 * A type only matches as a whole word: "pdf" and "pdf|pptx" find PDF files, while "p" does not
 * list every PDF, presentation and picture.
 */
function matchesFileType(fileType: FileType, searchText: string): boolean {
  const searchedType = searchText.trim().replace(EXTENSION_PREFIX, "")
  if (searchedType === "") return false

  const searchTerms = getSearchTermsOfFileType(fileType)
  try {
    const wholeTermExpression = new RegExp(`^(?:${searchedType})$`, "i")
    return searchTerms.some((searchTerm) => wholeTermExpression.test(searchTerm))
  } catch {
    return searchTerms.includes(searchedType.toLowerCase())
  }
}

/**
 * Checks a resource against the search text of the popup. The text is a case-insensitive regular
 * expression. Text that is not a valid expression, such as a single "(", is searched as it is.
 * It finds a resource by its name or by its file type, because most names on Moodle have no
 * file extension.
 */
export function matchesSearch(name: string, searchText: string, fileType?: FileType): boolean {
  if (matchesName(name, searchText)) return true

  return fileType !== undefined && matchesFileType(fileType, searchText)
}
