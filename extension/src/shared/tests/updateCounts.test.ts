import { beforeEach, describe, expect, it, vi } from "vitest"

import type { ExtensionStorage } from "@types"
import { storeUpdateCountOfPage, storeUpdateCounts } from "../updateCounts"

const COURSE = "https://moodle.example.edu/course/view.php?id=1"
const OTHER_COURSE = "https://moodle.example.edu/course/view.php?id=2"
const SECTION = `${COURSE}&section=1`
const ACTIVITY = "https://moodle.example.edu/mod/assign/view.php?id=1"
const FOLDER = "https://moodle.example.edu/mod/folder/view.php?id=1"

let storage: Partial<ExtensionStorage>

beforeEach(() => {
  storage = {}
  vi.mocked(chrome.storage.local.get).mockImplementation(async () => storage)
  vi.mocked(chrome.storage.local.set).mockImplementation(async (items) => {
    Object.assign(storage, items)
  })
})

describe("storeUpdateCounts", () => {
  it("stores and returns the total and drops courses that are not watched any more", async () => {
    await storeUpdateCounts({ [COURSE]: 3, [OTHER_COURSE]: 1 })
    expect(storage.nUpdates).toBe(4)

    expect(await storeUpdateCounts({ [OTHER_COURSE]: 1 })).toBe(1)
    expect(storage).toEqual({ nUpdates: 1, nUpdatesByCourseLink: { [OTHER_COURSE]: 1 } })
  })
})

describe("storeUpdateCountOfPage", () => {
  beforeEach(async () => {
    await storeUpdateCounts({ [COURSE]: 3, [OTHER_COURSE]: 1 })
    vi.mocked(chrome.storage.local.set).mockClear()
  })

  it("replaces only the share of the course", async () => {
    await storeUpdateCountOfPage(COURSE, 0)

    expect(storage).toEqual({
      nUpdates: 1,
      nUpdatesByCourseLink: { [COURSE]: 0, [OTHER_COURSE]: 1 },
    })
  })

  it("writes nothing when the count of the course is already known", async () => {
    await storeUpdateCountOfPage(COURSE, 3)

    expect(chrome.storage.local.set).not.toHaveBeenCalled()
  })

  it.each([SECTION, ACTIVITY, FOLDER])(
    "ignores %s, which is not a watched course",
    async (link) => {
      await storeUpdateCountOfPage(link, 2)

      expect(chrome.storage.local.set).not.toHaveBeenCalled()
    }
  )

  it("keeps the total of a version that did not store the updates per course", async () => {
    storage = { nUpdates: 5 }

    await storeUpdateCountOfPage(COURSE, 2)

    expect(storage).toEqual({ nUpdates: 5 })
  })
})
