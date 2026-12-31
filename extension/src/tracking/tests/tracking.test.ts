import { describe, expect, it } from "vitest"

import { Activity, CourseData, Resource } from "types"
import {
  type SeenMarking,
  applyTracking,
  countStoredUpdates,
  countUpdates,
  markActivitiesAsSeen,
  markResourcesAsSeen,
  trackFoundRevision,
  showStoredUpdates,
  trackScan,
  trackSeenMarking,
} from "../tracking"

function resource(href: string, overrides: Partial<Resource> = {}): Resource {
  return {
    href,
    name: href,
    section: "Week 1",
    type: "file",
    isNew: false,
    isUpdated: false,
    isReappeared: false,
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
      unseenRevisions: {},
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

  it("does not mark known files as updated when update detection was just switched on", () => {
    const scan = (date: string, history: CourseData) =>
      applyTracking(
        { resources: [resource("a.pdf", { lastModified: date })], activities: [] },
        history,
        updateDetection
      )

    const first = scan("Mon", stored({ seenResources: ["a.pdf"], lastModifiedHeaders: {} }))
    expect(first.resources[0].isUpdated).toBe(false)
    expect(first.data.lastModifiedHeaders).toEqual({ "a.pdf": "Mon" })

    expect(scan("Mon", first.data).resources[0].isUpdated).toBe(false)
    expect(scan("Tue", first.data).resources[0].isUpdated).toBe(true)
  })

  it("does not mark a file as updated when its date is missing, and keeps the known date", () => {
    const result = applyTracking(
      { resources: [resource("a.pdf", { lastModified: undefined })], activities: [] },
      stored({ seenResources: ["a.pdf"], lastModifiedHeaders: { "a.pdf": "Mon" } }),
      updateDetection
    )
    expect(result.resources[0].isUpdated).toBe(false)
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
    unseenRevisions: { "new-1.pdf": "Mon", "new-2.pdf": "Mon", "updated.pdf": "Tue" },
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
      unseenRevisions: {},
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

describe("files that come back at their old address", () => {
  const lecture = resource("lecture", { name: "Lecture.pdf" })
  const other = resource("other", { name: "Other.pdf" })

  function scan(resources: Resource[], history?: CourseData) {
    return applyTracking({ resources, activities: [] }, history, noUpdateDetection)
  }

  function scanAfterLectureWasMissing() {
    const first = scan([lecture, other])
    const missing = scan([other], first.data)
    return scan([lecture, other], missing.data)
  }

  it("marks the file as reappeared, not as new or updated", () => {
    const restored = scanAfterLectureWasMissing()
    expect(restored.resources).toEqual([{ ...lecture, isReappeared: true }, other])
    expect(restored.data.seenResources).toEqual([lecture.href, other.href])
    expect(restored.data.newResources).toEqual([])
    expect(countUpdates(restored)).toBe(1)
  })

  it("keeps the file reappeared on later scans until it is marked as seen", () => {
    const restored = scanAfterLectureWasMissing()
    const repeated = scan([lecture, other], restored.data)
    expect(repeated.resources).toEqual(restored.resources)

    const marked = markResourcesAsSeen(repeated.data, repeated.resources)
    expect(marked.reappearedResources).toBeUndefined()
    expect(scan([lecture, other], marked).resources).toEqual([lecture, other])
  })

  it("keeps the file reappeared when only other files were downloaded", () => {
    const restored = scanAfterLectureWasMissing()
    const downloadedOther = markResourcesAsSeen(restored.data, restored.resources, [other])
    expect(scan([lecture, other], downloadedOther).resources[0].isReappeared).toBe(true)

    const downloadedLecture = markResourcesAsSeen(restored.data, restored.resources, [lecture])
    expect(scan([lecture, other], downloadedLecture).resources[0].isReappeared).toBe(false)
  })

  it("marks the file as reappeared again when it goes missing a second time", () => {
    const restored = scanAfterLectureWasMissing()
    const marked = markResourcesAsSeen(restored.data, restored.resources)
    const missingAgain = scan([other], marked)
    expect(missingAgain.data.reappearedResources).toBeUndefined()
    expect(scan([lecture, other], missingAgain.data).resources[0].isReappeared).toBe(true)
  })

  it.each<Partial<Resource>>([{ type: "folder" }, { type: "url" }, { name: "" }])(
    "also recognises a returning resource like %o",
    (change) => {
      const returning = { ...lecture, ...change }
      const first = scan([returning, other])
      const missing = scan([other], first.data)
      const restored = scan([returning, other], missing.data)
      expect(restored.resources[0]).toMatchObject({ isNew: false, isReappeared: true })
    }
  )

  it("forgets a replaced file, so the old address is new if it ever returns", () => {
    const replacement = resource("replacement", { name: lecture.name })
    const first = scan([lecture])
    const replaced = scan([replacement], first.data)
    expect(replaced.data.missingResources).toBeUndefined()
  })

  it("does not mark a file that never went missing", () => {
    const first = scan([lecture, other])
    expect(scan([lecture, other], first.data).resources).toEqual([lecture, other])
  })
})

describe("activities that come back at their old address", () => {
  const quiz = activity("quiz")
  const forum = activity("forum")

  function scan(activities: Activity[], history?: CourseData) {
    return applyTracking({ resources: [], activities }, history, noUpdateDetection)
  }

  function scanAfterQuizWasMissing() {
    const first = scan([quiz, forum])
    const missing = scan([forum], first.data)
    return scan([quiz, forum], missing.data)
  }

  it("marks the activity as reappeared, not as new", () => {
    const restored = scanAfterQuizWasMissing()
    expect(restored.activities).toEqual([{ ...quiz, isReappeared: true }, forum])
    expect(restored.data.newActivities).toEqual([])
    expect(countUpdates(restored)).toBe(1)
  })

  it("keeps the activity reappeared until activities are marked as seen", () => {
    const restored = scanAfterQuizWasMissing()
    const repeated = scan([quiz, forum], restored.data)
    expect(repeated.activities).toEqual(restored.activities)

    const marked = markActivitiesAsSeen(repeated.data)
    expect(scan([quiz, forum], marked).activities).toEqual([quiz, forum])
  })

  it("still marks an activity that was never seen as new", () => {
    const first = scan([forum])
    expect(scan([quiz, forum], first.data).activities[0]).toMatchObject({
      isNew: true,
      isReappeared: false,
    })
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
    { subfolders: ["Solutions"] },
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
    const restored = scan([files[119], files[0]], missing.data)
    expect(restored.resources[0]).toMatchObject({ isNew: false, isReappeared: true })
    expect(restored.resources[1]).toMatchObject({ isNew: true, isReappeared: false })
  })

  it("learns names from existing URL-only history on the next scan", () => {
    const legacy = stored({ seenResources: [original.href] })
    expect(scan([replacement], legacy).resources[0].isNew).toBe(true)
    const learned = scan([original], legacy)
    expect(scan([replacement], learned.data).resources[0].isUpdated).toBe(true)
  })
})

describe("a file that is back and has changed meanwhile", () => {
  const lecture = resource("lecture", { name: "Lecture.pdf", lastModified: "Mon" })
  const changedLecture = { ...lecture, lastModified: "Tue" }
  const other = resource("other", { name: "Other.pdf", lastModified: "Mon" })

  function scan(resources: Resource[], history?: CourseData) {
    return applyTracking({ resources, activities: [] }, history, updateDetection)
  }

  function scanAfterLectureWasMissing() {
    const first = scan([lecture, other])
    const missing = scan([other], first.data)
    return scan([changedLecture, other], missing.data)
  }

  it("is announced as reappeared only, and counted once", () => {
    const restored = scanAfterLectureWasMissing()

    expect(restored.resources[0]).toMatchObject({
      isNew: false,
      isUpdated: false,
      isReappeared: true,
    })
    expect(countUpdates(restored)).toBe(1)
  })

  it("is not announced as updated once it was marked as seen", () => {
    const restored = scanAfterLectureWasMissing()
    const marked = markResourcesAsSeen(restored.data, restored.resources)

    expect(scan([changedLecture, other], marked).resources[0]).toMatchObject({
      isUpdated: false,
      isReappeared: false,
    })
  })

  it("stays reappeared when only other files were saved", () => {
    const restored = scanAfterLectureWasMissing()
    const marked = markResourcesAsSeen(restored.data, restored.resources, [other])

    expect(scan([changedLecture, other], marked).resources[0]).toMatchObject({
      isUpdated: false,
      isReappeared: true,
    })
  })
})

describe("marking chosen activities as seen", () => {
  it("leaves the other new and reappeared activities as they are", () => {
    const history = stored({
      seenActivities: ["old", "back", "also-back"],
      newActivities: ["quiz", "forum"],
      reappearedActivities: ["back", "also-back"],
    })

    expect(markActivitiesAsSeen(history, ["quiz", "back"])).toMatchObject({
      seenActivities: ["old", "back", "also-back", "quiz"],
      newActivities: ["forum"],
      reappearedActivities: ["also-back"],
    })
  })
})

describe("trackScan", () => {
  it("keeps the known date of a file whose date could not be looked up", () => {
    const history = stored({
      seenResources: ["a.pdf"],
      lastModifiedHeaders: { "a.pdf": "Mon" },
    })

    const result = trackScan(history, {
      items: { resources: [resource("a.pdf")], activities: [] },
      hrefsWithUnknownDate: ["a.pdf"],
      detectFileUpdates: true,
    })

    expect(result.resources[0]).toMatchObject({ isUpdated: false, lastModified: "Mon" })
    expect(result.data.lastModifiedHeaders).toEqual({ "a.pdf": "Mon" })
  })

  it("does not announce a file again that was marked as seen after the page was read", () => {
    const whenThePageWasRead = stored({ newResources: ["a.pdf"] })
    const items = { resources: [resource("a.pdf", { isNew: true })], activities: [] }
    const markedMeanwhile = trackSeenMarking(whenThePageWasRead, { items })

    const result = trackScan(markedMeanwhile, {
      items: { resources: [resource("a.pdf")], activities: [] },
      hrefsWithUnknownDate: [],
      detectFileUpdates: true,
    })

    expect(result.resources[0].isNew).toBe(false)
    expect(result.data.newResources).toEqual([])
  })
})

describe("trackSeenMarking", () => {
  const items = {
    resources: [
      resource("a.pdf", { isNew: true, lastModified: "Mon" }),
      resource("b.pdf", { isNew: true, lastModified: "Mon" }),
    ],
    activities: [activity("quiz", { isNew: true }), activity("forum", { isNew: true })],
  }
  const history = stored({
    newResources: ["a.pdf", "b.pdf"],
    newActivities: ["quiz", "forum"],
    lastModifiedHeaders: {},
    unseenRevisions: {},
  })
  const afterScanThatFound = (href: string) => ({
    ...history,
    newResources: [...history.newResources, href],
  })

  function mark(
    seen: Pick<SeenMarking, "seenResources" | "seenActivityHrefs">,
    pageData = history
  ) {
    return trackSeenMarking(pageData, { ...seen, items })
  }

  it("marks everything when nothing is singled out", () => {
    const data = mark({})

    expect(data).toMatchObject({ newResources: [], newActivities: [] })
    expect(countStoredUpdates(data)).toBe(0)
  })

  it("marks only the resources and activities that are given", () => {
    const data = mark({ seenResources: [items.resources[0]], seenActivityHrefs: ["quiz"] })

    expect(data).toMatchObject({ newResources: ["b.pdf"], newActivities: ["forum"] })
    expect(countStoredUpdates(data)).toBe(2)
  })

  it("marks nothing of a kind whose list is empty", () => {
    const data = mark({ seenResources: [], seenActivityHrefs: [] })

    expect(data).toEqual(history)
  })

  it("stores the date of the revision that was saved, not the one that was listed", () => {
    const savedRevision = { ...items.resources[0], lastModified: "Tue" }

    const data = mark({ seenResources: [savedRevision], seenActivityHrefs: [] })

    expect(data.lastModifiedHeaders).toMatchObject({ "a.pdf": "Tue" })
  })

  it("marks a saved file that the page did not list when the download started", () => {
    const unlisted = resource("c.pdf", { isNew: true, lastModified: "Mon" })
    const foundMeanwhile = afterScanThatFound("c.pdf")

    const data = mark({ seenResources: [unlisted], seenActivityHrefs: [] }, foundMeanwhile)

    expect(data.seenResources).toEqual(["c.pdf"])
    expect(data.newResources).toEqual(["a.pdf", "b.pdf"])
  })

  it("keeps a file as new that a scan found after the download had read the page", () => {
    const foundMeanwhile = afterScanThatFound("c.pdf")

    const data = mark(
      { seenResources: [items.resources[0]], seenActivityHrefs: [] },
      foundMeanwhile
    )

    expect(data.newResources).toEqual(["b.pdf", "c.pdf"])
    expect(countStoredUpdates(data)).toBe(4)
  })

  it("counts a new file that a scan found after the saved one was gone", () => {
    const afterLaterScan = {
      ...history,
      newResources: ["b.pdf"],
      newActivities: [],
    }

    const data = mark(
      { seenResources: [items.resources[0]], seenActivityHrefs: [] },
      afterLaterScan
    )

    expect(data.newResources).toEqual(["b.pdf"])
    expect(countStoredUpdates(data)).toBe(1)
  })

  it("keeps a mark that was stored after the download had read the page", () => {
    const markedMeanwhile = mark({ seenResources: [items.resources[1]], seenActivityHrefs: [] })

    const data = mark(
      { seenResources: [items.resources[0]], seenActivityHrefs: [] },
      markedMeanwhile
    )

    expect(data.newResources).toEqual([])
  })

  it("does not tell the number of updates of data without the revisions that are to be seen", () => {
    const { unseenRevisions: _unseenRevisions, ...storedByEarlierVersion } = history

    expect(countStoredUpdates(storedByEarlierVersion)).toBeUndefined()
    expect(countStoredUpdates(mark({}, storedByEarlierVersion))).toBeUndefined()
  })
})

describe("revisions of a file", () => {
  const MONDAY = "Mon, 01 Jun 2026 08:00:00 GMT"
  const TUESDAY = "Tue, 02 Jun 2026 08:00:00 GMT"
  const WEDNESDAY = "Wed, 03 Jun 2026 08:00:00 GMT"
  const seenOn = (lastModified: string) =>
    stored({ seenResources: ["a.pdf"], lastModifiedHeaders: { "a.pdf": lastModified } })
  const listedOn = (lastModified: string) => ({
    resources: [resource("a.pdf", { lastModified })],
    activities: [],
  })
  const scan = (pageData: CourseData, lastModified: string) =>
    trackScan(pageData, {
      items: listedOn(lastModified),
      hrefsWithUnknownDate: [],
      detectFileUpdates: true,
    })
  const markSaved = (pageData: CourseData, lastModified: string) =>
    trackSeenMarking(pageData, {
      items: listedOn(lastModified),
      seenResources: listedOn(lastModified).resources,
      seenActivityHrefs: [],
    })

  it("announces a file that a teacher restored with an earlier date, and its next revision", () => {
    const restored = scan(seenOn(WEDNESDAY), MONDAY)
    expect(restored.resources[0].isUpdated).toBe(true)

    const restoredAndSeen = trackSeenMarking(restored.data, { items: restored })
    expect(restoredAndSeen.lastModifiedHeaders).toEqual({ "a.pdf": MONDAY })

    expect(scan(restoredAndSeen, TUESDAY).resources[0].isUpdated).toBe(true)
  })

  it("counts a revision as seen once it was saved", () => {
    const { data } = scan(seenOn(MONDAY), TUESDAY)
    expect(countStoredUpdates(data)).toBe(1)

    expect(countStoredUpdates(markSaved(data, TUESDAY))).toBe(0)
  })

  it("still counts the latest revision when another one was saved", () => {
    const afterScan = scan(seenOn(MONDAY), WEDNESDAY).data

    const data = markSaved(afterScan, TUESDAY)

    expect(data.lastModifiedHeaders).toEqual({ "a.pdf": TUESDAY })
    expect(countStoredUpdates(data)).toBe(1)
  })

  it("leaves a file alone that was seen in the latest revision when another one is saved late", () => {
    const seenInLatestRevision = markSaved(scan(seenOn(MONDAY), WEDNESDAY).data, WEDNESDAY)

    const data = markSaved(seenInLatestRevision, TUESDAY)

    expect(data.lastModifiedHeaders).toEqual({ "a.pdf": WEDNESDAY })
    expect(countStoredUpdates(data)).toBe(0)
  })

  it("takes the revision that a download finds on Moodle for the latest one", () => {
    const { data } = scan(seenOn(MONDAY), MONDAY)

    const found = trackFoundRevision(data, "a.pdf", TUESDAY)
    expect(countStoredUpdates(found)).toBe(1)

    const saved = markSaved(found, TUESDAY)
    expect(countStoredUpdates(saved)).toBe(0)
    expect(scan(saved, TUESDAY).resources[0].isUpdated).toBe(false)
  })

  it("keeps the revision of a file to be seen whose date a scan could not look up", () => {
    const { data } = scan(seenOn(MONDAY), TUESDAY)

    const result = trackScan(data, {
      items: listedOn(MONDAY),
      hrefsWithUnknownDate: ["a.pdf"],
      detectFileUpdates: true,
    })

    expect(result.resources[0].isUpdated).toBe(true)
    expect(countStoredUpdates(result.data)).toBe(1)
  })

  it("shows what is stored as still to be seen without comparing dates", () => {
    const afterScan = scan(seenOn(MONDAY), WEDNESDAY).data
    const stale = listedOn(TUESDAY)

    expect(showStoredUpdates(stale, afterScan).resources[0].isUpdated).toBe(true)
    const seen = markSaved(afterScan, WEDNESDAY)
    expect(showStoredUpdates(stale, seen).resources[0].isUpdated).toBe(false)
  })
})

describe("the number of updates that is counted from the stored data", () => {
  const scanOf = (resources: Resource[], activities: Activity[] = []) => ({
    items: { resources, activities },
    hrefsWithUnknownDate: [],
    detectFileUpdates: true,
  })

  it("is the number of listed items that the scan announces, also for an item that is listed twice", () => {
    const known = stored({ seenResources: ["seen.pdf"], missingActivities: ["quiz"] })
    const listed = [resource("seen.pdf"), resource("new.pdf"), resource("new.pdf")]

    const result = trackScan(known, scanOf(listed, [activity("quiz"), activity("forum")]))

    expect(countUpdates(result)).toBe(4)
    expect(countStoredUpdates(result.data)).toBe(4)
    expect(showStoredUpdates({ resources: listed, activities: [] }, result.data).resources).toEqual(
      result.resources
    )
  })

  it("leaves out a replaced file that was removed before it was seen", () => {
    const original = resource("old/notes.pdf", { name: "notes.pdf" })
    const replacement = resource("new/notes.pdf", { name: "notes.pdf" })
    const first = trackScan(undefined, scanOf([original])).data
    const replaced = trackScan(first, scanOf([replacement]))
    expect(replaced.resources[0].isUpdated).toBe(true)
    expect(countStoredUpdates(replaced.data)).toBe(1)

    const removed = trackScan(replaced.data, scanOf([]))

    expect(countStoredUpdates(removed.data)).toBe(0)
    const marked = trackSeenMarking(removed.data, { items: removed })
    expect(countStoredUpdates(trackScan(marked, scanOf([])).data)).toBe(0)
  })
})

describe("the size of the stored data", () => {
  const COURSE_COUNT = 20
  const FILES_PER_COURSE = 300
  const ACTIVITIES_PER_COURSE = 50
  const MAX_GROWTH = 1.03
  const DATE = "Mon, 01 Jun 2026 08:00:00 GMT"
  const moodle = "https://moodle.example.edu"

  function listedBy(course: number, detectFileUpdates: boolean) {
    const resources = Array.from({ length: FILES_PER_COURSE }, (_, file) =>
      resource(`${moodle}/mod/resource/view.php?id=${course * 1000 + file}`, {
        name: `Lecture notes ${file}.pdf`,
        lastModified: detectFileUpdates ? DATE : undefined,
      })
    )
    const activities = Array.from({ length: ACTIVITIES_PER_COURSE }, (_, index) =>
      activity(`${moodle}/mod/assign/view.php?id=${course * 1000 + 500 + index}`)
    )
    return { resources, activities }
  }

  /** What the released version has stored for a course of which everything was seen. */
  function storedByReleasedVersion(items: ReturnType<typeof listedBy>): CourseData {
    const dated = items.resources.filter((r) => r.lastModified !== undefined)
    return {
      seenResources: items.resources.map((r) => r.href),
      seenFileKeys: Object.fromEntries(
        items.resources.map((r) => [r.href, JSON.stringify([r.type, r.section, null, r.name])])
      ),
      newResources: [],
      seenActivities: items.activities.map((a) => a.href),
      newActivities: [],
      lastModifiedHeaders: Object.fromEntries(dated.map((r) => [r.href, r.lastModified])),
    }
  }

  it.each([{ detectFileUpdates: false }, { detectFileUpdates: true }])(
    "stays close to that of the released version after a scan, detecting updates: $detectFileUpdates",
    ({ detectFileUpdates }) => {
      const before: Record<string, CourseData> = {}
      const after: Record<string, CourseData> = {}
      for (let course = 1; course <= COURSE_COUNT; course++) {
        const items = listedBy(course, detectFileUpdates)
        const link = `${moodle}/course/view.php?id=${course}`
        before[link] = storedByReleasedVersion(items)
        after[link] = trackScan(before[link], {
          items,
          hrefsWithUnknownDate: [],
          detectFileUpdates,
        }).data
      }

      const sizeBefore = JSON.stringify(before).length
      expect(JSON.stringify(after).length).toBeLessThan(sizeBefore * MAX_GROWTH)
    }
  )
})
