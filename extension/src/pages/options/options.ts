import { ExtensionOptions, EventMessage, ExtensionStorage } from "types"
import { validURLRegex } from "@shared/regexHelpers"
import { COMMANDS } from "@shared/constants"
import { addDevLogEntry } from "@shared/devLog"
import { isFirefoxExtension } from "@shared/firefoxDataConsent"
import { clearCourseContexts } from "../../tracking/pageStorage"
import { FIREFOX_CHOICE_INPUT_NAME, showFirefoxUsageData } from "./firefoxUsageData"
import { showSaveStatus } from "./saveStatus"
import defaultExtensionOptions from "@shared/defaultExtensionOptions"

const OPTION_INPUTS_SELECTOR = `input:not([name="${FIREFOX_CHOICE_INPUT_NAME}"])`
const REPORT_DELAY_MILLIS = 500
const CLEARED_BUTTON_TEXT = "Cleared"
const CLEARED_STATUS_TEXT = "Course data cleared"

let lastReportedOptions: ExtensionOptions
let lastSavedOptions: ExtensionOptions | undefined

const lastUsableNumbers = new Map<string, number>()

function rememberStoredNumber(option: string, storedValue: unknown) {
  const isUsable = Number.isInteger(storedValue) && Number(storedValue) > 0
  lastUsableNumbers.set(option, isUsable ? Number(storedValue) : defaultExtensionOptions[option])
}

// A field that is empty or below its minimum would leave the extension without a limit it can
// work with: no download would ever start. It keeps the last usable number.
function getUsableNumber(input: HTMLInputElement): number {
  const enteredNumber = input.valueAsNumber
  const isUsable = Number.isInteger(enteredNumber) && enteredNumber >= Number(input.min)
  if (isUsable) {
    lastUsableNumbers.set(input.id, enteredNumber)
  }
  return lastUsableNumbers.get(input.id) ?? defaultExtensionOptions[input.id]
}

/** Shows the number that is in use once the student has left the field. */
function showUsableNumber(e: Event) {
  const input = e.target as HTMLInputElement
  if (input.type === "number") {
    input.value = String(getUsableNumber(input))
  }
}

async function restore() {
  chrome.storage.local.get("options").then((storage) => {
    const options = storage.options as ExtensionOptions & Record<string, unknown>
    lastReportedOptions = options
    lastSavedOptions = { ...options }
    const inputs = document.querySelectorAll<HTMLInputElement>(OPTION_INPUTS_SELECTOR)
    inputs.forEach((input) => {
      switch (input.type) {
        case "checkbox":
          input.checked = options[input.id] as boolean
          break
        case "radio":
          input.checked = input.value === options[input.name]
          break
        case "number":
          input.value = String(options[input.id])
          rememberStoredNumber(input.id, options[input.id])
          break
        default:
          input.value = options[input.id] as string
          break
      }
    })

    // Fake event to trigger the checkURL event callback
    document.getElementById("defaultMoodleURL")?.dispatchEvent(new Event("input"))
  })
}

function getChangedOptions(
  oldOptions: ExtensionOptions,
  newOptions: ExtensionOptions
): Record<string, unknown> {
  const changedOptions: Record<string, unknown> = {}
  for (const option of Object.keys(newOptions)) {
    if (!Object.is(newOptions[option], oldOptions[option])) {
      changedOptions[option] = { old: oldOptions[option], new: newOptions[option] }
    }
  }
  return changedOptions
}

async function reportChangedOptions(updatedOptions: ExtensionOptions) {
  const changedOptions = getChangedOptions(lastReportedOptions, updatedOptions)
  const hasChanges = Object.keys(changedOptions).length > 0
  if (!hasChanges) return

  lastReportedOptions = updatedOptions
  await chrome.runtime.sendMessage({
    command: COMMANDS.EVENT,
    event: "modify-options",
    saveURL: false,
    eventData: changedOptions,
  } satisfies EventMessage)
}

let timeout: ReturnType<typeof setTimeout>

async function save(e: Event) {
  e.preventDefault()

  const updatedOptions = {} as ExtensionOptions
  const inputs = document.querySelectorAll<HTMLInputElement>(OPTION_INPUTS_SELECTOR)
  inputs.forEach((input) => {
    switch (input.type) {
      case "checkbox":
        updatedOptions[input.id] = input.checked
        break
      case "number":
        updatedOptions[input.id] = getUsableNumber(input)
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

  clearTimeout(timeout)
  timeout = setTimeout(() => reportChangedOptions(updatedOptions), REPORT_DELAY_MILLIS)

  if (updatedOptions.disableInteractionTracking && !isFirefoxExtension()) {
    await chrome.runtime.sendMessage({
      command: COMMANDS.EVENT,
      event: "disable-tracking",
      saveURL: false,
    } satisfies EventMessage)
  }

  const hasPersistedChanges =
    lastSavedOptions === undefined ||
    Object.keys(getChangedOptions(lastSavedOptions, updatedOptions)).length > 0

  await chrome.storage.local.set({
    options: updatedOptions,
  } satisfies Partial<ExtensionStorage>)

  lastSavedOptions = { ...updatedOptions }
  if (hasPersistedChanges) {
    showSaveStatus()
  }
}

function checkURL(e: Event) {
  const target = e.target as HTMLInputElement
  const inputURL = target.value
  const invalidURLHint = document.querySelector<HTMLDivElement>("#invalid-url")
  if (invalidURLHint) {
    if (inputURL !== "" && !inputURL.match(validURLRegex)) {
      invalidURLHint.style.display = "block"
    } else {
      invalidURLHint.style.display = "none"
    }
  }
}

async function clearCourseData(e: Event) {
  await clearCourseContexts()
  await chrome.storage.local.set({
    courseData: {},
  } satisfies Partial<ExtensionStorage>)
  void addDevLogEntry("Cleared the stored data of all courses")

  const target = e.target as HTMLButtonElement
  target.disabled = true
  target.textContent = CLEARED_BUTTON_TEXT
  showSaveStatus(CLEARED_STATUS_TEXT)
}

document.addEventListener("DOMContentLoaded", restore)
if (isFirefoxExtension()) {
  document.addEventListener("DOMContentLoaded", showFirefoxUsageData)
}
document.addEventListener("input", save)
document.addEventListener("change", showUsableNumber)
document.getElementById("defaultMoodleURL")?.addEventListener("input", checkURL)
document.getElementById("clear-button")?.addEventListener("click", clearCourseData)
