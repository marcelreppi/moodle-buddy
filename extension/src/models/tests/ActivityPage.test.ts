import { parseHTML } from "linkedom"
import { describe, expect, it } from "vitest"

import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import ActivityPage from "../ActivityPage"
import { createMemoryPageStorage } from "../../tracking/tests/memoryPageStorage"

const activityLink = "https://moodle.example.edu/mod/assign/view.php?id=8"
const brief = "https://moodle.example.edu/pluginfile.php/1/mod_assign/intro/brief.pdf"
const rubric = "https://moodle.example.edu/pluginfile.php/1/mod_assign/intro/rubric.pdf"

function createActivity(fileLinks: string[]): ActivityPage {
  const links = fileLinks.map((href) => `<a href="${href}">${href}</a>`).join("")
  const { document } = parseHTML(`<html><body><div id="region-main">${links}</div></body></html>`)
  return new ActivityPage(activityLink, document as unknown as Document, {
    ...defaultExtensionOptions,
  })
}

describe("ActivityPage", () => {
  it("reports an unknown short name when the breadcrumb links to the section but not to the course", () => {
    const { document } = parseHTML(`
      <html>
        <body>
          <div id="page-navbar">
            <ol class="breadcrumb">
              <li class="breadcrumb-item">
                <a href="https://moodle.example.edu/course/view.php?id=42&amp;section=3">Week 3</a>
              </li>
              <li class="breadcrumb-item"><span>Essay</span></li>
            </ol>
          </div>
          <div id="region-main"></div>
        </body>
      </html>
    `)
    const activity = new ActivityPage(activityLink, document as unknown as Document, {
      ...defaultExtensionOptions,
    })

    expect(activity.shortcut).toBe("Unknown Shortcut")
  })

  it("knows the files that version 1.59 stored under the whole address", async () => {
    const linkOfVersion159 = `${activityLink}&forceview=1#intro`
    const storage = createMemoryPageStorage({
      options: defaultExtensionOptions,
      courseData: {
        [linkOfVersion159]: {
          seenResources: [brief],
          newResources: [rubric],
          seenActivities: [],
          newActivities: [],
        },
      },
    })

    const activity = createActivity([brief, rubric])
    activity.linkOfVersion159 = linkOfVersion159
    await activity.scan(storage)

    expect(activity.resources.map((r) => r.isNew)).toEqual([false, true])
    expect(storage.courseData[activityLink].newResources).toEqual([rubric])
  })

  it("tracks new files across visits under its own link", async () => {
    const storage = createMemoryPageStorage({ options: defaultExtensionOptions })

    const firstVisit = createActivity([brief])
    await firstVisit.scan(storage)
    expect(firstVisit.resources.map((r) => r.isNew)).toEqual([false])

    const secondVisit = createActivity([brief, rubric])
    await secondVisit.scan(storage)
    expect(secondVisit.isFirstScan).toBe(false)
    expect(secondVisit.resources.map((r) => [r.href, r.isNew])).toEqual([
      [brief, false],
      [rubric, true],
    ])
    expect(secondVisit.getNumberOfUpdates()).toBe(1)
    expect(Object.keys(storage.courseData)).toEqual([activityLink])
  })

  it("marks downloaded files as seen", async () => {
    const storage = createMemoryPageStorage({ options: defaultExtensionOptions })
    await createActivity([brief]).scan(storage)

    const activity = createActivity([brief, rubric])
    await activity.scan(storage)
    await activity.updateStoredResources([activity.resources[1]], storage)
    await activity.scan(storage)

    expect(activity.getNumberOfUpdates()).toBe(0)
    expect(storage.courseData[activityLink].seenResources).toEqual([brief, rubric])
  })
})
