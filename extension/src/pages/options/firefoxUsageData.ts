import {
  UsageDataChoice,
  getUsageDataChoice,
  hasFirefoxDataPermissions,
  saveUsageDataChoice,
} from "@shared/firefoxDataConsent"

export const FIREFOX_CHOICE_INPUT_NAME = "firefoxUsageDataChoice"

/** Replaces the option to disable usage monitoring with the choice that Firefox requires. */
export async function showFirefoxUsageData(): Promise<void> {
  document.querySelector<HTMLElement>("#usageData")!.hidden = true
  document.querySelector<HTMLElement>("#firefoxUsageData")!.hidden = false

  const canFirefoxAsk = await hasFirefoxDataPermissions()
  const radios = document.querySelectorAll<HTMLInputElement>(
    `input[name="${FIREFOX_CHOICE_INPUT_NAME}"]`
  )
  const showCurrentChoice = async () => {
    const choice = await getUsageDataChoice()
    radios.forEach((radio) => {
      radio.checked = radio.value === choice
    })
  }

  radios.forEach((radio) => {
    // The page saves the options on every input event, but this choice is not an option
    radio.addEventListener("input", (event) => event.stopPropagation())
    radio.addEventListener("change", async () => {
      try {
        await saveUsageDataChoice(radio.value as UsageDataChoice, canFirefoxAsk)
      } finally {
        await showCurrentChoice()
      }
    })
  })

  await showCurrentChoice()
}
