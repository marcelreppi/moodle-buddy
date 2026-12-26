import { beforeEach, describe, expect, test, vi } from "vitest"
import { addDevLogEntry, clearDevLog, loadDevLog } from "../devLog"

const MAX_ENTRIES = 100

function createSessionStorage() {
  let stored: Record<string, unknown> = {}
  return {
    get: async (key: string) => ({ [key]: stored[key] }),
    set: async (values: Record<string, unknown>) => {
      stored = { ...stored, ...values }
    },
    remove: async (key: string) => {
      delete stored[key]
    },
  }
}

async function getTexts(): Promise<string[]> {
  return (await loadDevLog()).map((entry) => entry.text)
}

describe("dev log", () => {
  beforeEach(() => {
    vi.stubGlobal("chrome", { storage: { session: createSessionStorage() } })
  })

  test("keeps the order of entries that are added at the same time", async () => {
    await Promise.all([addDevLogEntry("first"), addDevLogEntry("second"), addDevLogEntry("third")])

    expect(await getTexts()).toEqual(["first", "second", "third"])
  })

  test("drops the oldest entries", async () => {
    for (let index = 0; index <= MAX_ENTRIES; index++) {
      await addDevLogEntry(`entry ${index}`)
    }

    const texts = await getTexts()
    expect(texts).toHaveLength(MAX_ENTRIES)
    expect(texts[0]).toBe("entry 1")
  })

  test("is empty after it was cleared", async () => {
    await addDevLogEntry("entry")
    await clearDevLog()

    expect(await getTexts()).toEqual([])
  })
})
