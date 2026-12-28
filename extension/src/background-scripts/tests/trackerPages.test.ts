import { beforeEach, describe, expect, it, vi } from "vitest"

import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import { needsPageSample } from "@shared/pageSamples"
import { ExtensionStorage } from "types"

// Development builds never send pages, so the tracker has to be loaded as in production
vi.stubEnv("NODE_ENV", "production")
vi.stubEnv("API_URL", "https://api.example.org")
// The shared test setup replaces the tracker, here the real one is tested
const { sendPageData } = await vi.importActual<typeof import("../tracker")>("../tracker")

const STRUCTURE = "https://moodle.example.edu|course|page-course-view-topics|5.0+|boost"
const OTHER_STRUCTURE = "https://moodle.example.edu|course|page-course-view-weeks|5.0+|boost"
const pageData = { page: "course", content: "<html></html>", url: "" } as const

describe("sending pages", () => {
  let storage: Partial<ExtensionStorage>

  beforeEach(() => {
    storage = { options: { ...defaultExtensionOptions }, browserId: "test" }
    vi.mocked(chrome.storage.local.get).mockImplementation(async () => ({ ...storage }))
    vi.mocked(chrome.storage.local.set).mockImplementation(async (items) => {
      Object.assign(storage, items)
    })
    vi.mocked(fetch).mockImplementation(async () => new Response())
  })

  it("needs no more samples of a structure after three pages", async () => {
    for (let sampleCount = 0; sampleCount < 3; sampleCount++) {
      expect(await needsPageSample(STRUCTURE)).toBe(true)
      await sendPageData(pageData, STRUCTURE)
    }

    expect(await needsPageSample(STRUCTURE)).toBe(false)
    expect(await needsPageSample(OTHER_STRUCTURE)).toBe(true)
    expect(fetch).toHaveBeenCalledTimes(3)
  })

  it("sends the browser ID but not the structure key", async () => {
    await sendPageData(pageData, STRUCTURE)

    const body = JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body))
    expect(body).toMatchObject({ ...pageData, browserId: "test" })
    expect(body).not.toHaveProperty("structureKey")
  })

  it("does not count a page that is sent because of an error", async () => {
    await sendPageData(pageData)

    expect(fetch).toHaveBeenCalledOnce()
    expect(storage.pageSampleCounts).toBeUndefined()
  })

  it("neither sends nor counts a page when usage monitoring is off", async () => {
    storage.options!.disableInteractionTracking = true

    await sendPageData(pageData, STRUCTURE)

    expect(fetch).not.toHaveBeenCalled()
    expect(await needsPageSample(STRUCTURE)).toBe(true)
  })
})
