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

  it("forgets resources that are no longer on the page", () => {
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
