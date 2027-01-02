import { parseHTML } from "linkedom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { showSaveStatus } from "../saveStatus"

const SAVE_STATUS_DISPLAY_MILLIS = 2000

describe("showSaveStatus", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    const { document } = parseHTML(
      '<html><body><div id="save-status" role="status" aria-live="polite"></div></body></html>'
    )
    vi.stubGlobal("document", document)
  })

  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it("populates the live status region and clears it after the display timeout", () => {
    const status = document.querySelector<HTMLElement>("#save-status")!
    expect(status.textContent).toBe("")

    showSaveStatus()
    expect(status.textContent).toBe("Saved")

    vi.advanceTimersByTime(SAVE_STATUS_DISPLAY_MILLIS - 1)
    expect(status.textContent).toBe("Saved")

    vi.advanceTimersByTime(1)
    expect(status.textContent).toBe("")
  })

  it("announces a custom status message and clears it after the display timeout", () => {
    const status = document.querySelector<HTMLElement>("#save-status")!

    showSaveStatus("Course data cleared")
    expect(status.textContent).toBe("Course data cleared")

    vi.advanceTimersByTime(SAVE_STATUS_DISPLAY_MILLIS)
    expect(status.textContent).toBe("")
  })

  it("resets the hide timer when triggered again before expiration", () => {
    const status = document.querySelector<HTMLElement>("#save-status")!

    showSaveStatus()
    vi.advanceTimersByTime(1500)
    expect(status.textContent).toBe("Saved")

    showSaveStatus()
    vi.advanceTimersByTime(1500)
    expect(status.textContent).toBe("Saved")

    vi.advanceTimersByTime(500)
    expect(status.textContent).toBe("")
  })
})
