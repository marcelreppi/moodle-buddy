import logger from "@shared/logger"
import {
  USAGE_DATA_CHOICE,
  UsageDataChoice,
  getUsageDataChoice,
  hasFirefoxDataPermissions,
  saveUsageDataChoice,
} from "@shared/firefoxDataConsent"
import { sendEvent } from "../../background-scripts/tracker"

export const FIREFOX_CHOICE_INPUT_NAME = "firefoxUsageDataChoice"

/**
 * Has to finish before the consent is withdrawn: the tracker only sends while the consent still
 * applies. A message to the background script would not wait for that.
 */
async function reportDisabledTracking(): Promise<void> {
  try {
    await sendEvent("disable-tracking", false)
  } catch (error) {
    logger.error(error)
  }
}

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
      const choice = radio.value as UsageDataChoice
      try {
        if (choice === USAGE_DATA_CHOICE.NOTHING) {
          await reportDisabledTracking()
        }
        await saveUsageDataChoice(choice, canFirefoxAsk)
      } finally {
        await showCurrentChoice()
      }
    })
  })

  await showCurrentChoice()
}
