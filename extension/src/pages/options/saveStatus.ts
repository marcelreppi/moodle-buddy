const SAVE_STATUS_DISPLAY_MILLIS = 2000
const SAVE_STATUS_SELECTOR = "#save-status"
const SAVED_STATUS_TEXT = "Saved"

let saveStatusTimeout: ReturnType<typeof setTimeout> | undefined

export function showSaveStatus(message = SAVED_STATUS_TEXT): void {
  const saveStatus = document.querySelector<HTMLElement>(SAVE_STATUS_SELECTOR)
  if (!saveStatus) return

  saveStatus.textContent = message
  clearTimeout(saveStatusTimeout)
  saveStatusTimeout = setTimeout(() => {
    saveStatus.textContent = ""
    saveStatusTimeout = undefined
  }, SAVE_STATUS_DISPLAY_MILLIS)
}
