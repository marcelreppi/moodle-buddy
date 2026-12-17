import { ExtensionOptions, EventMessage, Message, ExtensionStorage } from "types"
import { validURLRegex } from "@shared/regexHelpers"
import { COMMANDS } from "@shared/constants"

const SAVED_VISIBLE_CLASS = "visible"
const SAVED_VISIBLE_MS = 1500
const PART_SEPARATOR = "_"
const PATH_SEPARATOR = " / "
const MOODLE_FOLDER = "Moodle"
const FOLDER_STRUCTURE_INPUT_NAME = "folderStructure"
const FOLDER_STRUCTURES_WITH_COURSE_FOLDER = ["CourseFile", "CourseSectionFile"]
const FOLDER_STRUCTURE_WITH_SECTION_FOLDER = "CourseSectionFile"

const EXAMPLE = {
  COURSE_NAME: "Distributed Systems",
  COURSE_SHORTCUT: "DS",
  SECTION_NAME: "Week 2",
  SECTION_INDEX: "02",
  FILE_INDEX: "007",
  LAST_MODIFIED: "2026-10-14_09-30-00",
  MOODLE_FILE_NAME: "Lecture 2 slides.pdf",
  UPLOADED_FILE_NAME: "ds_lecture02_v3.pdf",
} as const

let restoredOptions: ExtensionOptions

function isSwitchedOn(optionId: string): boolean {
  return document.querySelector<HTMLInputElement>(`#${optionId}`)?.checked ?? false
}

function getChosenFolderStructure(): string {
  const chosenRadio = document.querySelector<HTMLInputElement>(
    `input[name="${FOLDER_STRUCTURE_INPUT_NAME}"]:checked`
  )
  return chosenRadio?.value ?? ""
}

function getExampleFileName(): string {
  const showsLastModified =
    isSwitchedOn("detectFileUpdates") && isSwitchedOn("prependLastModifiedToFileName")

  const parts: string[] = []
  if (isSwitchedOn("prependCourseShortcutToFileName")) parts.push(EXAMPLE.COURSE_SHORTCUT)
  if (isSwitchedOn("prependCourseNameToFileName")) parts.push(EXAMPLE.COURSE_NAME)
  if (isSwitchedOn("prependSectionIndexToFileName")) parts.push(EXAMPLE.SECTION_INDEX)
  if (isSwitchedOn("prependSectionToFileName")) parts.push(EXAMPLE.SECTION_NAME)
  if (isSwitchedOn("prependFileIndexToFileName")) parts.push(EXAMPLE.FILE_INDEX)
  if (showsLastModified) parts.push(EXAMPLE.LAST_MODIFIED)
  parts.push(
    isSwitchedOn("useMoodleFileName") ? EXAMPLE.MOODLE_FILE_NAME : EXAMPLE.UPLOADED_FILE_NAME
  )
  return parts.join(PART_SEPARATOR)
}

function getExampleSectionFolder(): string {
  if (isSwitchedOn("prependSectionIndexToFolderName")) {
    return `${EXAMPLE.SECTION_INDEX}${PART_SEPARATOR}${EXAMPLE.SECTION_NAME}`
  }
  return EXAMPLE.SECTION_NAME
}

function getExampleFolders(): string[] {
  const folderStructure = getChosenFolderStructure()
  const folders: string[] = []
  if (isSwitchedOn("saveToMoodleFolder")) folders.push(MOODLE_FOLDER)
  if (FOLDER_STRUCTURES_WITH_COURSE_FOLDER.includes(folderStructure)) {
    folders.push(EXAMPLE.COURSE_NAME)
  }
  if (folderStructure === FOLDER_STRUCTURE_WITH_SECTION_FOLDER) {
    folders.push(getExampleSectionFolder())
  }
  return folders
}

function showFileNameExample() {
  const example = document.getElementById("file-name-example")
  if (example) {
    example.textContent = [...getExampleFolders(), getExampleFileName()].join(PATH_SEPARATOR)
  }
}

let savedTimeout: ReturnType<typeof setTimeout>

function showSaved() {
  const saveStatus = document.getElementById("save-status")
  saveStatus?.classList.add(SAVED_VISIBLE_CLASS)
  clearTimeout(savedTimeout)
  savedTimeout = setTimeout(
    () => saveStatus?.classList.remove(SAVED_VISIBLE_CLASS),
    SAVED_VISIBLE_MS
  )
}

async function restore() {
  chrome.storage.local.get("options").then((storage) => {
    const options = storage.options as ExtensionOptions & Record<string, unknown>
    restoredOptions = options
    const inputs = document.querySelectorAll("input")
    inputs.forEach((input) => {
      switch (input.type) {
        case "checkbox":
          input.checked = options[input.id] as boolean
          break
        case "radio":
          input.checked = input.value === options[input.name]
          break
        default:
          input.value = options[input.id] as string
          break
      }
    })

    // Fake event to trigger the checkURL event callback
    document.getElementById("defaultMoodleURL")?.dispatchEvent(new Event("input"))
    showFileNameExample()
  })
}

let timeout: ReturnType<typeof setTimeout>

async function save(e: Event) {
  e.preventDefault()

  const updatedOptions = {} as ExtensionOptions
  const inputs = document.querySelectorAll("input")
  inputs.forEach((input) => {
    switch (input.type) {
      case "checkbox":
        updatedOptions[input.id] = input.checked
        break
      case "number":
        updatedOptions[input.id] = parseFloat(input.value)
        break
      case "radio":
        if (input.checked) {
          updatedOptions[input.name] = input.value
        }
        break
      default:
        updatedOptions[input.id] = input.value
        break
    }
  })

  const changedOptions = {} as ExtensionOptions
  for (const option of Object.keys(updatedOptions)) {
    if (updatedOptions[option] !== restoredOptions[option]) {
      changedOptions[option] = {
        old: restoredOptions[option],
        new: updatedOptions[option],
      }
    }
  }

  clearTimeout(timeout)
  timeout = setTimeout(async () => {
    await chrome.runtime.sendMessage({
      command: COMMANDS.EVENT,
      event: "modify-options",
      saveURL: false,
      eventData: changedOptions,
    } satisfies EventMessage)
  }, 500)

  if (updatedOptions.disableInteractionTracking) {
    await chrome.runtime.sendMessage({
      command: COMMANDS.EVENT,
      event: "disable-tracking",
      saveURL: false,
    } satisfies EventMessage)
  }

  await chrome.storage.local.set({
    options: updatedOptions,
  } satisfies Partial<ExtensionStorage>)
  showSaved()
}

function checkURL(e: Event) {
  const target = e.target as HTMLInputElement
  const inputURL = target.value
  const invalidURLHint: HTMLDivElement | null =
    document.querySelector<HTMLDivElement>("#invalid-url")
  if (invalidURLHint) {
    if (inputURL !== "" && !inputURL.match(validURLRegex)) {
      invalidURLHint.style.display = "block"
    } else {
      invalidURLHint.style.display = "none"
    }
  }
}

async function clearCourseData(e: Event) {
  await chrome.runtime.sendMessage({
    command: COMMANDS.CLEAR_COURSE_DATA,
  } satisfies Message)

  const target = e.target as HTMLButtonElement
  target.disabled = true

  const confirmation = document.getElementById("clear-confirmation")
  if (confirmation) {
    confirmation.hidden = false
  }
}

document.addEventListener("DOMContentLoaded", restore)
document.addEventListener("input", save)
document.addEventListener("input", showFileNameExample)
document.getElementById("defaultMoodleURL")?.addEventListener("input", checkURL)
document.getElementById("clear-button")?.addEventListener("click", clearCourseData)
