import { afterEach, describe, expect, it, vi } from "vitest"

import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import { loadOptions } from "@shared/options"

function stubStorage(local: Record<string, unknown>) {
  vi.stubGlobal("chrome", {
    storage: { local: { get: vi.fn(async (key: string) => ({ [key]: local[key] })) } },
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("loadOptions", () => {
  it("returns the stored options", async () => {
    const options = { ...defaultExtensionOptions, includeImage: true }
    stubStorage({ options })

    expect(await loadOptions()).toBe(options)
  })

  it("returns the default options when none are stored yet", async () => {
    stubStorage({})

    expect(await loadOptions()).toEqual(defaultExtensionOptions)
  })
})
