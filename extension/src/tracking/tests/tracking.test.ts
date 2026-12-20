import { describe, expect, it } from "vitest"

import { Activity, CourseData, Resource } from "types"
import { applyTracking, countUpdates, markActivitiesAsSeen, markResourcesAsSeen } from "../tracking"

function resource(href: string, overrides: Partial<Resource> = {}): Resource {
  return {
    href,
    name: href,
    section: "Week 1",
    type: "file",
    isNew: false,
    isUpdated: false,
    resourceIndex: 1,
    sectionIndex: 1,
    ...overrides,
  }
}

function activity(href: string, overrides: Partial<Activity> = {}): Activity {
  return {
    ...resource(href),
    type: "activity",
    activityType: "assign",
    ...overrides,
  }
}

function stored(overrides: Partial<CourseData> = {}): CourseData {
  return {
    seenResources: [],
    newResources: [],
    seenActivities: [],
    newActivities: [],
    ...overrides,
  }
}

const noUpdateDetection = { detectFileUpdates: false }
const updateDetection = { detectFileUpdates: true }

describe("applyTracking", () => {
  it("marks nothing as new on the first scan and stores everything as seen", () => {
    const result = applyTracking(
      {
        resources: [resource("a.pdf", { lastModified: "Mon" })],
        activities: [activity("quiz")],
      },
      undefined,
      updateDetection
    )

    expect(result.resources[0]).toMatchObject({ isNew: false, isUpdated: false })
    expect(result.activities[0]).toMatchObject({ isNew: false })
    expect(result.data).toEqual({
      seenResources: ["a.pdf"],
      seenFileKeys: { "a.pdf": JSON.stringify(["file", "Week 1", null, "a.pdf"]) },
      newResources: [],
      seenActivities: ["quiz"],
      newActivities: [],
      lastModifiedHeaders: { "a.pdf": "Mon" },
    })
  })

  it("marks resources and activities that were not seen before as new", () => {
    const result = applyTracking(
      { resources: [resource("a.pdf"), resource("b.pdf")], activities: [activity("quiz")] },
      stored({ seenResources: ["a.pdf"], lastModifiedHeaders: {} }),
      noUpdateDetection
    )

    expect(result.resources.map((r) => [r.href, r.isNew])).toEqual([
      ["a.pdf", false],
      ["b.pdf", true],
    ])
    expect(result.activities[0].isNew).toBe(true)
    expect(result.data).toMatchObject({
      seenResources: ["a.pdf"],
      newResources: ["b.pdf"],
      seenActivities: [],
      newActivities: ["quiz"],
    })
  })

  it("does not mark an activity as new that was seen as a resource before", () => {
    const result = applyTracking(
      { resources: [], activities: [activity("link"), activity("quiz")] },
      stored({ seenResources: ["link"] }),
      noUpdateDetection
    )

    expect(result.activities.map((a) => a.isNew)).toEqual([false, true])
    expect(result.data.seenResources).toEqual([])
    expect(result.data.seenActivities).toEqual(["link"])
    expect(result.data.newActivities).toEqual(["quiz"])
  })

  it("lists only visible URLs in seenResources", () => {
    const result = applyTracking(
      { resources: [resource("a.pdf")], activities: [] },
      stored({ seenResources: ["a.pdf", "removed.pdf"] }),
      noUpdateDetection
    )

    expect(result.data.seenResources).toEqual(["a.pdf"])
  })

  it("marks a seen resource as updated when its last-modified date changed", () => {
    const result = applyTracking(
      { resources: [resource("a.pdf", { lastModified: "Tue" })], activities: [] },
      stored({ seenResources: ["a.pdf"], lastModifiedHeaders: { "a.pdf": "Mon" } }),
      updateDetection
    )

    expect(result.resources[0]).toMatchObject({ isNew: false, isUpdated: true })
    expect(result.data.lastModifiedHeaders).toEqual({ "a.pdf": "Mon" })
  })

  it("does not mark updates when update detection is disabled", () => {
    const result = applyTracking(
      { resources: [resource("a.pdf", { lastModified: "Tue" })], activities: [] },
      stored({ seenResources: ["a.pdf"], lastModifiedHeaders: { "a.pdf": "Mon" } }),
      noUpdateDetection
    )

    expect(result.resources[0].isUpdated).toBe(false)
  })

  it("does not change the input items", () => {
    const input = resource("a.pdf")
    applyTracking({ resources: [input], activities: [] }, stored(), noUpdateDetection)

    expect(input.isNew).toBe(false)
  })
})

describe("markResourcesAsSeen", () => {
  const current = [
    resource("seen.pdf"),
    resource("new-1.pdf", { isNew: true, lastModified: "Mon" }),
    resource("new-2.pdf", { isNew: true, lastModified: "Mon" }),
    resource("updated.pdf", { isUpdated: true, lastModified: "Tue" }),
  ]
  const before = stored({
    seenResources: ["seen.pdf", "updated.pdf"],
    newResources: ["new-1.pdf", "new-2.pdf"],
    lastModifiedHeaders: { "seen.pdf": "Mon", "updated.pdf": "Mon" },
  })

  it("marks all new resources as seen and refreshes updated ones", () => {
    expect(markResourcesAsSeen(before, current)).toEqual({
      ...before,
      seenFileKeys: Object.fromEntries(
        current.map((file) => [
          file.href,
          JSON.stringify([file.type, file.section, file.partOfFolder, file.name]),
        ])
      ),
      seenResources: ["seen.pdf", "updated.pdf", "new-1.pdf", "new-2.pdf"],
      newResources: [],
      lastModifiedHeaders: {
        "seen.pdf": "Mon",
        "updated.pdf": "Tue",
        "new-1.pdf": "Mon",
        "new-2.pdf": "Mon",
      },
    })
  })

  it("only marks downloaded resources as seen", () => {
    const after = markResourcesAsSeen(before, current, [current[1]])

    expect(after.seenResources).toEqual(["seen.pdf", "updated.pdf", "new-1.pdf"])
    expect(after.newResources).toEqual(["new-2.pdf"])
    expect(after.lastModifiedHeaders).toEqual({
      "seen.pdf": "Mon",
      "updated.pdf": "Mon",
      "new-1.pdf": "Mon",
    })
  })

  it("leaves last-modified dates alone when none are stored", () => {
    const after = markResourcesAsSeen(stored(), current)

    expect(after.lastModifiedHeaders).toBeUndefined()
  })

  it("does not change the stored data", () => {
    const copy = structuredClone(before)
    markResourcesAsSeen(before, current)

    expect(before).toEqual(copy)
  })
})

describe("markActivitiesAsSeen", () => {
  it("moves all new activities to the seen list", () => {
    expect(
      markActivitiesAsSeen(stored({ seenActivities: ["a"], newActivities: ["b", "a"] }))
    ).toMatchObject({ seenActivities: ["a", "b"], newActivities: [] })
  })
})

describe("countUpdates", () => {
  it("counts new and updated resources and activities", () => {
    expect(
      countUpdates({
        resources: [
          resource("a", { isNew: true }),
          resource("b", { isUpdated: true }),
          resource("c"),
        ],
        activities: [activity("d", { isNew: true })],
      })
    ).toBe(3)
  })
})

describe("same-name file replacements", () => {
  const original = resource("old", { name: "Notes.pdf" })
  const replacement = resource("replacement", { name: original.name })
  const duplicate = resource("duplicate", { name: original.name })

  function scan(resources: Resource[], history?: CourseData) {
    return applyTracking({ resources, activities: [] }, history, noUpdateDetection)
  }

  it("recognizes a replacement after a gap and remembers it until acknowledged", () => {
    const first = scan([original])
    const missing = scan([], first.data)
    const changed = scan([replacement], missing.data)
    expect(changed.resources[0]).toMatchObject({ isUpdated: true, isNew: false })
    expect(changed.data.seenFileKeys).not.toHaveProperty(original.href)
    const repeated = scan([replacement], changed.data)
    expect(repeated.resources).toEqual(changed.resources)
    const marked = markResourcesAsSeen(repeated.data, repeated.resources)
    expect(scan([replacement], marked).resources).toEqual([replacement])
  })

  it("clears only the replacements that were downloaded", () => {
    const other = resource("second")
    const updated = resource("another", { name: other.name })
    const first = scan([original, other])
    const changed = scan([replacement, updated], first.data)
    const downloaded = markResourcesAsSeen(changed.data, changed.resources, [replacement])
    const after = scan([replacement, updated], downloaded)
    expect(after.resources.map((file) => file.isUpdated)).toEqual([false, true])
  })

  it("keeps an additional copy new even if the original later disappears", () => {
    const first = scan([original])
    const added = scan([original, duplicate], first.data)
    expect(added.resources[1].isNew).toBe(true)
    expect(scan([duplicate], added.data).resources[0].isNew).toBe(true)
  })

  it("does not infer replacements from ambiguous old or current names", () => {
    const ambiguous = scan([original, duplicate])
    expect(scan([replacement], ambiguous.data).resources[0].isNew).toBe(true)
    const first = scan([original])
    const added = scan([replacement, duplicate], first.data)
    expect(added.resources.every((file) => file.isNew)).toBe(true)
  })

  it.each<Partial<Resource>>([
    { name: "notes.pdf" },
    { section: "Week 2" },
    { partOfFolder: "Lab" },
    { type: "pluginfile" },
  ])("requires an exact match within the same location and file type %o", (change) => {
    const first = scan([original])
    const added = scan([{ ...replacement, ...change }], first.data)
    expect(added.resources[0]).toMatchObject({ isNew: true, isUpdated: false })
  })

  it.each(["", "Unknown Filename"])("ignores unavailable names %j", (name) => {
    const first = scan([{ ...original, name }])
    expect(scan([{ ...replacement, name }], first.data).resources[0].isNew).toBe(true)
  })

  it("bounds missing history without dropping visible files on large pages", () => {
    const files = Array.from({ length: 120 }, (_, index) => resource("file-" + index))
    const first = scan(files)
    expect(Object.keys(first.data.seenFileKeys!)).toHaveLength(files.length)
    const missing = scan([], first.data)
    expect(Object.keys(missing.data.seenFileKeys!)).toHaveLength(100)
    expect(scan([files[119]], missing.data).resources).toEqual([files[119]])
  })

  it("learns names from existing URL-only history on the next scan", () => {
    const legacy = stored({ seenResources: [original.href] })
    expect(scan([replacement], legacy).resources[0].isNew).toBe(true)
    const learned = scan([original], legacy)
    expect(scan([replacement], learned.data).resources[0].isUpdated).toBe(true)
  })
})
