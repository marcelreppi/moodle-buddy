import type { Resource } from "@types"
import { type FileType, FILE_TYPES, getSearchTermsOfFileType } from "./fileTypes"

type SearchableResource = Pick<Resource, "name" | "fileType">
type ResourceMatcher = (resource: SearchableResource) => boolean

export const TYPE_FILTER_PREFIX = "type:"

const TYPE_SEPARATOR = ","
const TYPED_TERM = `[^\\s${TYPE_SEPARATOR}]*`
// Students also write "type: pdf" and "type:pdf, pptx"
// "type:pdf, type:image" holds two lists
const NEXT_TYPED_TERM = `(?!${TYPE_FILTER_PREFIX})${TYPED_TERM}`
const TYPE_LIST = `${TYPED_TERM}(?:\\s*${TYPE_SEPARATOR}\\s*${NEXT_TYPED_TERM})*`
const TYPE_FILTER = new RegExp(
  `(?:^|[\\s${TYPE_SEPARATOR}])${TYPE_FILTER_PREFIX}\\s*(${TYPE_LIST})`,
  "gi"
)
// Students write a type as "pdf", ".pdf" or "*.pdf"
const EXTENSION_PREFIX = /^\*?\./
const CASE_INSENSITIVE = "i"

const FILE_TYPE_BY_SEARCH_TERM = new Map<string, FileType>(
  Object.values(FILE_TYPES).flatMap((fileType) =>
    getSearchTermsOfFileType(fileType).map((searchTerm) => [searchTerm, fileType] as const)
  )
)

function getNameMatcher(nameSearch: string): (name: string) => boolean {
  try {
    const expression = new RegExp(nameSearch, CASE_INSENSITIVE)
    return (name) => expression.test(name)
  } catch {
    const plainText = nameSearch.toLowerCase()
    return (name) => name.toLowerCase().includes(plainText)
  }
}

function getTypedSearchTerms(searchText: string): string[] {
  return [...searchText.matchAll(TYPE_FILTER)]
    .flatMap(([, typeList]) => typeList.split(TYPE_SEPARATOR))
    .map((typedTerm) => typedTerm.trim().toLowerCase().replace(EXTENSION_PREFIX, ""))
    .filter((typedTerm) => typedTerm !== "")
}

function getNameSearch(searchText: string): string {
  const textWithoutTypeFilters = searchText.replace(TYPE_FILTER, "")
  const hasTypeFilter = textWithoutTypeFilters !== searchText
  return hasTypeFilter ? textWithoutTypeFilters.trim() : searchText
}

export function hasUnknownFileTypeTerm(searchText: string): boolean {
  return getTypedSearchTerms(searchText).some(
    (typedTerm) => !FILE_TYPE_BY_SEARCH_TERM.has(typedTerm)
  )
}

/**
 * Text without the prefix "type:" is a case-insensitive regular expression for the name. Text that
 * is not a valid expression, such as a single "(", is searched in the name as it is.
 * "type:pdf,pptx lecture" lists the PDF files and presentations whose name contains "lecture".
 */
export function getResourceMatcher(searchText: string): ResourceMatcher {
  const matchesName = getNameMatcher(getNameSearch(searchText))
  const typedSearchTerms = getTypedSearchTerms(searchText)
  if (typedSearchTerms.length === 0) {
    return ({ name }) => matchesName(name)
  }

  const searchedFileTypes = new Set(
    typedSearchTerms.flatMap((typedTerm) => FILE_TYPE_BY_SEARCH_TERM.get(typedTerm) ?? [])
  )
  return ({ name, fileType }) => {
    const hasSearchedFileType = fileType !== undefined && searchedFileTypes.has(fileType)
    return hasSearchedFileType && matchesName(name)
  }
}
