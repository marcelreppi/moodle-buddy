import type { Resource } from "@types"
import { type FileType, FILE_TYPES, getSearchTermsOfFileType } from "./fileTypes"

type SearchableResource = Pick<Resource, "name" | "fileType">
type ResourceMatcher = (resource: SearchableResource) => boolean

// Students write a type as "pdf", ".pdf" or "*.pdf"
const EXTENSION_PREFIX = /^\*?\./
const CASE_INSENSITIVE = "i"

function getNameMatcher(searchText: string): (name: string) => boolean {
  try {
    const expression = new RegExp(searchText, CASE_INSENSITIVE)
    return (name) => expression.test(name)
  } catch {
    const plainText = searchText.toLowerCase()
    return (name) => name.toLowerCase().includes(plainText)
  }
}

function getSearchedFileTypes(searchText: string): Set<FileType> {
  const searchedType = searchText.trim().replace(EXTENSION_PREFIX, "")
  try {
    // A type only matches as a whole word, so that "p" does not list every PDF and presentation
    const wholeTerm = new RegExp(`^(?:${searchedType})$`, CASE_INSENSITIVE)
    const isSearched = (fileType: FileType) =>
      getSearchTermsOfFileType(fileType).some((searchTerm) => wholeTerm.test(searchTerm))
    return new Set(Object.values(FILE_TYPES).filter(isSearched))
  } catch {
    return new Set()
  }
}

/**
 * The search text is a case-insensitive regular expression. Text that is not a valid expression,
 * such as a single "(", is searched in the name as it is.
 */
export function getResourceMatcher(searchText: string): ResourceMatcher {
  if (searchText === "") {
    return () => true
  }

  const matchesName = getNameMatcher(searchText)
  const searchedFileTypes = getSearchedFileTypes(searchText)
  return ({ name, fileType }) => {
    const hasSearchedFileType = fileType !== undefined && searchedFileTypes.has(fileType)
    return matchesName(name) || hasSearchedFileType
  }
}
