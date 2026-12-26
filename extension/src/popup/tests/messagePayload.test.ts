import { describe, expect, it } from "vitest"
import { reactive } from "vue"

import { toMessagePayload } from "../messagePayload"

describe("toMessagePayload", () => {
  const resources = reactive([
    { name: "notes.txt", subfolders: ["Station A", "Night dive"], selected: true },
    { name: "survey-plan.pdf", selected: true },
  ])

  it("can be cloned the way Firefox clones a message, including nested arrays", () => {
    const shallowCopies = resources.map((resource) => ({ ...resource }))
    expect(() => structuredClone(shallowCopies)).toThrow()

    const payload = toMessagePayload(resources)

    expect(structuredClone(payload)).toEqual([
      { name: "notes.txt", subfolders: ["Station A", "Night dive"], selected: true },
      { name: "survey-plan.pdf", selected: true },
    ])
  })
})
