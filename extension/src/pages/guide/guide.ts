import { FILE_TYPES, getLabelOfFileType, getSearchTermsOfFileType } from "@shared/fileTypes"
import { TYPE_FILTER_PREFIX } from "@shared/resourceSearch"

const SEARCH_TERM_SEPARATOR = ", "

function createCell(text: string): HTMLTableCellElement {
  const cell = document.createElement("td")
  cell.textContent = text
  return cell
}

function createFileTypeRow(fileType: keyof typeof FILE_TYPES): HTMLTableRowElement {
  const [mainSearchTerm, ...otherSearchTerms] = getSearchTermsOfFileType(fileType)
  const row = document.createElement("tr")
  row.append(
    createCell(getLabelOfFileType(fileType)),
    createCell(`${TYPE_FILTER_PREFIX}${mainSearchTerm}`),
    createCell(otherSearchTerms.join(SEARCH_TERM_SEPARATOR))
  )
  return row
}

document.querySelector("#file-types")?.append(...Object.values(FILE_TYPES).map(createFileTypeRow))

export {}
