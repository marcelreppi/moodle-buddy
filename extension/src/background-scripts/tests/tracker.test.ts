import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import logger from "@shared/logger"
import { settle } from "../../../test/settle"

const RETRY_WINDOW_MS = 10_000
const BACKEND_ERROR = new Error("Backend unavailable")

// The shared test setup replaces the tracker, here the real one is tested
const { sendLog } = await vi.importActual<typeof import("../tracker")>("../tracker")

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
    vi.useRealTimers()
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

  it("logs rejected fetch requests without unhandled rejections or recursive retries", async () => {
    vi.useFakeTimers()
    vi.mocked(fetch).mockRejectedValue(BACKEND_ERROR)
    const unhandledRejections: unknown[] = []
    const onUnhandledRejection = (reason: unknown) => {
      unhandledRejections.push(reason)
    }
    process.on("unhandledRejection", onUnhandledRejection)

    try {
      await sendLog({ errorMessage: "Invalid filename", url: "https://moodle.example.edu/x" })
      await vi.advanceTimersByTimeAsync(RETRY_WINDOW_MS)
    } finally {
      process.off("unhandledRejection", onUnhandledRejection)
    }

    expect(unhandledRejections).toEqual([])
    expect(fetch).toHaveBeenCalledOnce()
    expect(logger.error).toHaveBeenCalledWith(BACKEND_ERROR)
  })
})
