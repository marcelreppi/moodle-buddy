import { parseHTML } from "linkedom"
import { afterEach, describe, expect, it, vi } from "vitest"

import { USAGE_DATA_CHOICE, UsageDataChoice } from "@shared/firefoxDataConsent"
import { sendEvent } from "../../../background-scripts/tracker"
import { FIREFOX_CHOICE_INPUT_NAME, showFirefoxUsageData } from "../firefoxUsageData"
import { resetSaveStatusTimer } from "../saveStatus"

const originalChrome = chrome

afterEach(() => {
  resetSaveStatusTimer()
  vi.unstubAllGlobals()
  vi.stubGlobal("chrome", originalChrome)
  vi.mocked(sendEvent).mockReset()
})

async function openOptionsPage({ isAllowed = true, isAccepted = true } = {}) {
  const radios = Object.values(USAGE_DATA_CHOICE).map(
    (choice) => `<input type="radio" name="${FIREFOX_CHOICE_INPUT_NAME}" value="${choice}">`
  )
  const { document, Event } = parseHTML(
    `<html><body><div id="save-status" role="status" aria-live="polite"></div><div id="usageData"></div><div id="firefoxUsageData">${radios.join("")}</div></body></html>`
  )
  const dataPermissions = isAllowed ? ["technicalAndInteraction"] : []
  const permissions = {
    getAll: vi.fn(async () => ({ data_collection: dataPermissions })),
    request: vi.fn(async () => isAccepted),
    remove: vi.fn(async () => true),
  }
  vi.stubGlobal("document", document)
  vi.stubGlobal("chrome", { ...originalChrome, permissions })
  await showFirefoxUsageData()

  const choose = (choice: UsageDataChoice) =>
    document.querySelector(`input[value="${choice}"]`)!.dispatchEvent(new Event("change"))
  return { choose, permissions }
}

describe("usage data in the options of Firefox", () => {
  it("reports that tracking was disabled before the consent is withdrawn", async () => {
    const { choose, permissions } = await openOptionsPage()
    let finishSending = () => {}
    vi.mocked(sendEvent).mockReturnValue(new Promise((resolve) => (finishSending = resolve)))

    choose(USAGE_DATA_CHOICE.NOTHING)

    await vi.waitFor(() => expect(sendEvent).toHaveBeenCalledWith("disable-tracking", false))
    expect(permissions.remove).not.toHaveBeenCalled()
    finishSending()
    await vi.waitFor(() => expect(permissions.remove).toHaveBeenCalledOnce())
  })

  it("withdraws the consent even when the report fails", async () => {
    const { choose, permissions } = await openOptionsPage()
    vi.mocked(sendEvent).mockRejectedValue(new Error("Storage is not available"))

    choose(USAGE_DATA_CHOICE.NOTHING)

    await vi.waitFor(() => expect(permissions.remove).toHaveBeenCalledOnce())
  })

  it.each([USAGE_DATA_CHOICE.WITH_BROWSER_ID, USAGE_DATA_CHOICE.WITHOUT_BROWSER_ID])(
    "reports that tracking was enabled again after the choice is saved: %s",
    async (choice) => {
      const { choose } = await openOptionsPage({ isAllowed: false })

      choose(choice)

      await vi.waitFor(() => expect(sendEvent).toHaveBeenCalledWith("enable-tracking", false))
      const [savedAt] = vi.mocked(chrome.storage.local.set).mock.invocationCallOrder
      const [sentAt] = vi.mocked(sendEvent).mock.invocationCallOrder
      expect(savedAt).toBeLessThan(sentAt)
    }
  )

  it("reports nothing when the user declines in the dialog of Firefox", async () => {
    const { choose } = await openOptionsPage({ isAllowed: false, isAccepted: false })

    choose(USAGE_DATA_CHOICE.WITH_BROWSER_ID)

    await vi.waitFor(() => expect(chrome.storage.local.set).toHaveBeenCalledOnce())
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(sendEvent).not.toHaveBeenCalled()
    expect(document.querySelector("#save-status")?.textContent).toBe("")
  })

  it("reports nothing when the user only leaves out the browser ID", async () => {
    const { choose, permissions } = await openOptionsPage()

    choose(USAGE_DATA_CHOICE.WITHOUT_BROWSER_ID)

    await vi.waitFor(() => expect(permissions.request).toHaveBeenCalledOnce())
    await vi.waitFor(() =>
      expect(document.querySelector("#save-status")?.textContent).toBe("Saved")
    )
    expect(sendEvent).not.toHaveBeenCalled()
  })
})
