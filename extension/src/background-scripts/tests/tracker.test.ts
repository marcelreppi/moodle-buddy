import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import defaultExtensionOptions from "@shared/defaultExtensionOptions"

// The shared test setup replaces the tracker, here the real one is tested
const { sendLog } = await vi.importActual<typeof import("../tracker")>("../tracker")

async function settle() {
  for (let i = 0; i < 5; i++) {
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
}

describe("sendLog", () => {
  beforeEach(() => {
    vi.stubEnv("API_URL", "https://api.example.org")
    vi.mocked(chrome.storage.local.get).mockImplementation(async () => ({
      options: defaultExtensionOptions,
      browserId: "test",
    }))
    vi.mocked(fetch).mockImplementation(async () => new Response())
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("sends an error", async () => {
    await sendLog({ errorMessage: "Invalid filename", url: "https://moodle.example.edu/x" })
    await settle()

    expect(fetch).toHaveBeenCalledOnce()
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe("https://api.example.org/log")
  })

  it.each([
    ["Chrome", "Failed to fetch"],
    ["Firefox", "NetworkError when attempting to fetch resource."],
    ["WebKit", "Load failed"],
  ])("does not send a failed request in the wording of %s", async (_browser, errorMessage) => {
    await sendLog({ errorMessage })
    await settle()

    expect(fetch).not.toHaveBeenCalled()
  })

  it.each(["Download canceled by the user", "QUOTA_BYTES quota exceeded"])(
    "does not send %j",
    async (errorMessage) => {
      await sendLog({ errorMessage })
      await settle()

      expect(fetch).not.toHaveBeenCalled()
    }
  )
})
