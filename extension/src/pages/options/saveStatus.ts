const SAVE_STATUS_DISPLAY_MILLIS = 2000
const SAVE_STATUS_SELECTOR = "#save-status"
const SAVED_STATUS_TEXT = "Saved"

let saveStatusTimeout: ReturnType<typeof setTimeout> | undefined

export function showSaveStatus(): void {
  const saveStatus = document.querySelector<HTMLElement>(SAVE_STATUS_SELECTOR)
  if (!saveStatus) return

  saveStatus.textContent = SAVED_STATUS_TEXT
  clearTimeout(saveStatusTimeout)
  saveStatusTimeout = setTimeout(() => {
    saveStatus.textContent = ""
    saveStatusTimeout = undefined
  }, SAVE_STATUS_DISPLAY_MILLIS)
}

export function resetSaveStatusTimer(): void {
  clearTimeout(saveStatusTimeout)
  saveStatusTimeout = undefined
}
