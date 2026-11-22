import { parseHTML } from "linkedom"
import { describe, expect, it } from "vitest"

import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import { ExtensionStorage } from "types"
import ActivityPage from "../ActivityPage"
import CoursePage from "../CoursePage"
import { createMemoryPageStorage } from "../../tracking/pageStorage"

const courseLink = "https://moodle.example.edu/course/view.php?id=42"

function createDocument(body: string): Document {
  return parseHTML(`<html><body>${body}</body></html>`).document as unknown as Document
}

function createStorage(): ExtensionStorage {
  return {
    options: defaultExtensionOptions,
    browserId: "test",
    overviewCourseLinks: [],
    nUpdates: 0,
    userHasRated: false,
    totalDownloadedFiles: 0,
    rateHintLevel: 0,
    courseData: {
      [courseLink]: {
        seenResources: ["https://moodle.example.edu/existing.pdf"],
        newResources: [],
        seenActivities: ["https://moodle.example.edu/mod/assign/view.php?id=1"],
        newActivities: [],
      },
    },
    lastBackgroundScanMillis: 0,
  }
}

describe("CoursePage", () => {
  it("uses the course implementation directly", () => {
    const course = new CoursePage(courseLink, createDocument('<main id="region-main"></main>'), {
      ...defaultExtensionOptions,
    })

    expect(course).toBeInstanceOf(CoursePage)
    expect(course.constructor.name).toBe("CoursePage")
  })

  it("keeps course-only state off the activity crawler", () => {
    const activity = new ActivityPage(
      "https://moodle.example.edu/mod/assign/view.php?id=8",
      createDocument('<main id="region-main"></main>'),
      { ...defaultExtensionOptions }
    )

    expect("isTilesFormat" in activity).toBe(false)
    expect("lastModifiedHeaders" in activity).toBe(false)
  })

  it("does not overwrite stored data when the page has no main region", async () => {
    const storage = createStorage()
    const pageStorage = createMemoryPageStorage(storage)

    const course = new CoursePage(courseLink, createDocument("<p>Login required</p>"), {
      ...defaultExtensionOptions,
    })
    await course.scan(pageStorage)

    expect(course.isFirstScan).toBe(false)
    expect(storage.courseData[courseLink].seenResources).toEqual([
      "https://moodle.example.edu/existing.pdf",
    ])
  })

  it("persists a completed scan", async () => {
    const storage = createStorage()

    const course = new CoursePage(courseLink, createDocument('<main id="region-main"></main>'), {
      ...defaultExtensionOptions,
    })
    await course.scan(createMemoryPageStorage(storage))

    expect(storage.courseData[courseLink]).toEqual({
      seenResources: [],
      newResources: [],
      seenActivities: [],
      newActivities: [],
      lastModifiedHeaders: {},
    })
  })

  it("marks unseen resources and activities as new", async () => {
    const resourceLink = "https://moodle.example.edu/mod/resource/view.php?id=7"
    const activityLink = "https://moodle.example.edu/mod/assign/view.php?id=8"
    const storage = createStorage()
    storage.courseData[courseLink].seenResources = [resourceLink]
    storage.courseData[courseLink].seenActivities = []

    const document = createDocument(`
      <main id="region-main">
        <section id="section-1" aria-label="Week 1">
          <li id="module-1" class="activity resource">
            <a href="${resourceLink}"><span class="instancename">Lecture notes</span></a>
          </li>
          <li id="module-2" class="activity modtype_assign">
            <a href="${activityLink}"><span class="instancename">Assignment</span></a>
          </li>
        </section>
      </main>
    `)
    const course = new CoursePage(courseLink, document, { ...defaultExtensionOptions })

    await course.scan(createMemoryPageStorage(storage))

    expect(course.resources).toMatchObject([
      {
        href: resourceLink,
        name: "Lecture notes",
        section: "Week 1",
        isNew: false,
        isUpdated: false,
        resourceIndex: 1,
        sectionIndex: 1,
      },
    ])
    expect(course.activities).toMatchObject([
      {
        href: activityLink,
        name: "Assignment",
        section: "Week 1",
        activityType: "assign",
        isNew: true,
        resourceIndex: 1,
        sectionIndex: 1,
      },
    ])
  })
})
