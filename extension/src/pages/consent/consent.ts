import {
  USAGE_DATA_CHOICE,
  UsageDataChoice,
  hasFirefoxDataPermissions,
  saveUsageDataChoice,
} from "@shared/firefoxDataConsent"

const SAVED_CHOICE_TEXTS: Record<UsageDataChoice, string> = {
  [USAGE_DATA_CHOICE.WITH_BROWSER_ID]: "Moodle Buddy sends anonymized usage data. Thank you!",
  [USAGE_DATA_CHOICE.WITHOUT_BROWSER_ID]:
    "Moodle Buddy sends anonymized usage data without the browser ID. Thank you!",
  [USAGE_DATA_CHOICE.NOTHING]: "Moodle Buddy does not send usage data.",
}

function showSavedChoice(choice: UsageDataChoice): void {
  document.querySelector<HTMLElement>("#question")!.hidden = true
  document.querySelector<HTMLElement>("#saved")!.hidden = false
  document.querySelector<HTMLElement>("#savedChoice")!.textContent = SAVED_CHOICE_TEXTS[choice]
}

async function init(): Promise<void> {
  const canFirefoxAsk = await hasFirefoxDataPermissions()

  document.querySelectorAll<HTMLButtonElement>("[data-choice]").forEach((button) => {
    button.addEventListener("click", async () => {
      const choice = button.dataset.choice as UsageDataChoice
      showSavedChoice(await saveUsageDataChoice(choice, canFirefoxAsk))
    })
  })
}

init()
