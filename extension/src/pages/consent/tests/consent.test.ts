import { parseHTML } from "linkedom"
import { afterEach, describe, expect, it, vi } from "vitest"

import { USAGE_DATA_CHOICE, UsageDataChoice } from "@shared/firefoxDataConsent"
import { sendEvent } from "../../../background-scripts/tracker"

const originalChrome = chrome

afterEach(() => {
  vi.unstubAllGlobals()
  vi.stubGlobal("chrome", originalChrome)
  vi.resetModules()
})

async function choose(choice: UsageDataChoice, { isAccepted }: { isAccepted: boolean }) {
  const { document, Event } = parseHTML(
    `<html><body>
      <section id="question"><button data-choice="${choice}"></button></section>
      <section id="saved" hidden><p id="savedChoice"></p></section>
    </body></html>`
  )
  const getAll = vi.fn(async () => ({ data_collection: [] }))
  vi.stubGlobal("document", document)
  vi.stubGlobal("chrome", {
    ...originalChrome,
    permissions: { getAll, request: async () => isAccepted, remove: async () => true },
  })
  await import("../consent")
  await waitForPendingWork()

  document.querySelector("button")!.dispatchEvent(new Event("click"))
  await waitForPendingWork()
  return document.querySelector("#savedChoice")!.textContent
}

async function waitForPendingWork() {
  await new Promise((resolve) => setTimeout(resolve, 0))
}

describe("consent page", () => {
  it.each([
    [USAGE_DATA_CHOICE.WITH_BROWSER_ID, "allow-tracking"],
    [USAGE_DATA_CHOICE.WITHOUT_BROWSER_ID, "allow-tracking-without-browser-id"],
  ])(
    "reports that the user allows usage data after the choice is saved: %s",
    async (choice, expectedEvent) => {
      await choose(choice, { isAccepted: true })

      expect(sendEvent).toHaveBeenCalledExactlyOnceWith(expectedEvent, false)
      const [savedAt] = vi.mocked(chrome.storage.local.set).mock.invocationCallOrder
      const [sentAt] = vi.mocked(sendEvent).mock.invocationCallOrder
      expect(savedAt).toBeLessThan(sentAt)
    }
  )

  it.each([
    ["does not want to send data", USAGE_DATA_CHOICE.NOTHING, true],
    ["declines in the dialog of Firefox", USAGE_DATA_CHOICE.WITH_BROWSER_ID, false],
  ])("reports nothing when the user %s", async (_reason, choice, isAccepted) => {
    const savedText = await choose(choice, { isAccepted })

    expect(savedText).toBe("Moodle Buddy does not send usage data.")
    expect(sendEvent).not.toHaveBeenCalled()
  })
})
