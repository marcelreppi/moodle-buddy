import { COMMANDS } from "@shared/constants"
import { FILE_TYPES, getLabelOfFileType, getSearchTermsOfFileType } from "@shared/fileTypes"
import { TYPE_FILTER_PREFIX } from "@shared/resourceSearch"
import { EventMessage } from "types"

document.querySelector("#imprint-link")?.addEventListener("click", () => {
  chrome.runtime.sendMessage({
    command: COMMANDS.EVENT,
    event: "imprint-click",
    saveURL: false,
  } satisfies EventMessage)
  chrome.tabs.create({
    url: "/pages/legal/legal.html",
  })
})

document.querySelector("#privacy-link")?.addEventListener("click", () => {
  chrome.runtime.sendMessage({
    command: COMMANDS.EVENT,
    event: "privacy-click",
    saveURL: false,
  } satisfies EventMessage)
  chrome.tabs.create({
    url: "/pages/legal/legal.html",
  })
})

document.querySelectorAll(".options-link")?.forEach((n) => {
  n.addEventListener("click", () => {
    chrome.runtime.sendMessage({
      command: COMMANDS.EVENT,
      event: "options-click",
      saveURL: false,
    } satisfies EventMessage)
    chrome.runtime.openOptionsPage()
  })
})

document.querySelector("#donate-link")?.addEventListener("click", () => {
  chrome.runtime.sendMessage({
    command: COMMANDS.EVENT,
    event: "donate-click",
    saveURL: false,
  } satisfies EventMessage)
})

document.querySelectorAll(".contact-link")?.forEach((n) => {
  n.addEventListener("click", () => {
    chrome.tabs.create({
      url: "/pages/contact/contact.html",
    })
  })
})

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

const versionSpan = document.querySelector<HTMLSpanElement>("#version")
if (versionSpan) {
  versionSpan.textContent = `(v. ${chrome.runtime.getManifest().version})`
}

export {}
