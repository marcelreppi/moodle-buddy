import { parseHTML } from "linkedom"
import { describe, expect, it } from "vitest"

import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import { ExtensionStorage } from "types"
import MoodlePage from "../MoodlePage"
import { createMemoryPageStorage } from "../../tracking/pageStorage"

class CustomSectionPage extends MoodlePage {
  protected getSectionName(): string {
    return "Overridden section"
  }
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
    courseData: {},
    lastBackgroundScanMillis: 0,
  }
}

describe("MoodlePage", () => {
  it("uses the overridable section-name parser for resources and activities", async () => {
    const { document } = parseHTML(`
      <html><body><main id="region-main">
        <li id="module-1" class="activity resource">
          <a href="https://moodle.example.edu/mod/resource/view.php?id=1">
            <span class="instancename">Lecture notes</span>
          </a>
        </li>
        <li id="module-2" class="activity modtype_assign">
          <a href="https://moodle.example.edu/mod/assign/view.php?id=2">
            <span class="instancename">Assignment</span>
          </a>
        </li>
      </main></body></html>
    `)
    const page = new CustomSectionPage(
      "https://moodle.example.edu/course/view.php?id=42",
      document as unknown as Document,
      { ...defaultExtensionOptions }
    )

    await page.scan(createMemoryPageStorage(createStorage()))

    expect(page.resources[0].section).toBe("Overridden section")
    expect(page.activities[0].section).toBe("Overridden section")
  })

  describe("link activities", () => {
    const origin = "https://moodle.example.edu"
    const courseLink = `${origin}/course/view.php?id=42`

    function linkModule(id: number, name: string, icon: string | null): string {
      const image = icon === null ? "" : `<img class="activityicon" src="${icon}" alt="">`
      return `
        <li id="module-${id}" class="activity url modtype_url">
          <a href="${origin}/mod/url/view.php?id=${id}">
            ${image}<span class="instancename">${name}<span class="accesshide"> URL</span></span>
          </a>
        </li>`
    }

    async function scan(body: string, link = courseLink): Promise<MoodlePage> {
      const { document } = parseHTML(
        `<html><body><main id="region-main">${body}</main></body></html>`
      )
      const page = new MoodlePage(link, document as unknown as Document, {
        ...defaultExtensionOptions,
      })
      await page.scan(createMemoryPageStorage(createStorage()))
      return page
    }

    it("lists links to websites as activities instead of files", async () => {
      const page = await scan(`
        <section id="section-1" aria-label="Week 1">
          ${linkModule(1, "Course website", `${origin}/theme/image.php/boost/url/1700000000/monologo?filtericon=1`)}
          ${linkModule(2, "Old style link", `${origin}/theme/image.php/boost/url/1700000000/icon`)}
          ${linkModule(3, "No slash arguments", `${origin}/theme/image.php?theme=boost&component=url&rev=1700000000&image=monologo`)}
          ${linkModule(4, "Video link", `${origin}/theme/image.php/boost/format_tiles/1700000000/play`)}
          ${linkModule(5, "Link without icon", null)}
        </section>
      `)

      expect(page.resources).toEqual([])
      expect(page.activities).toMatchObject([
        {
          href: `${origin}/mod/url/view.php?id=1`,
          name: "Course website",
          section: "Week 1",
          type: "activity",
          activityType: "url",
        },
        { href: `${origin}/mod/url/view.php?id=2`, name: "Old style link" },
        { href: `${origin}/mod/url/view.php?id=3`, name: "No slash arguments" },
        { href: `${origin}/mod/url/view.php?id=4`, name: "Video link" },
        { href: `${origin}/mod/url/view.php?id=5`, name: "Link without icon" },
      ])
    })

    it("keeps links to files as downloadable resources", async () => {
      const page = await scan(`
        <section id="section-1" aria-label="Week 1">
          ${linkModule(1, "Paper", `${origin}/theme/image.php/boost/core/1700000000/f/pdf?filtericon=1`)}
          ${linkModule(2, "Old style paper", `${origin}/theme/image.php/boost/core/1700000000/f/pdf-24`)}
          ${linkModule(3, "Recording", `${origin}/theme/image.php?theme=boost&component=core&rev=1700000000&image=f%2Fvideo`)}
        </section>
      `)

      expect(page.activities).toEqual([])
      expect(page.resources).toMatchObject([
        {
          href: `${origin}/mod/url/view.php?id=1`,
          name: "Paper",
          section: "Week 1",
          type: "url",
        },
        { href: `${origin}/mod/url/view.php?id=2`, name: "Old style paper", type: "url" },
        { href: `${origin}/mod/url/view.php?id=3`, name: "Recording", type: "url" },
      ])
    })

    it("does not number a section for a link that cannot be opened", async () => {
      const page = await scan(`
        <section id="section-1" aria-label="Week 1">
          <li id="module-1" class="activity url modtype_url">
            <span class="instancename">Restricted link</span>
          </li>
        </section>
        <section id="section-2" aria-label="Week 2">
          <li id="module-2" class="activity resource modtype_resource">
            <a href="${origin}/mod/resource/view.php?id=2">
              <span class="instancename">Notes</span>
            </a>
          </li>
        </section>
      `)

      expect(page.activities).toEqual([])
      expect(page.resources).toMatchObject([{ name: "Notes", section: "Week 2", sectionIndex: 1 }])
    })

    it("does not list a link twice on a page without a module list", async () => {
      const page = await scan(`
        <a href="${origin}/mod/url/view.php?id=1">
          <img class="activityicon" src="${origin}/theme/image.php/boost/url/1700000000/monologo?filtericon=1" alt="">
          <span class="instancename">Course website</span>
        </a>
      `)

      expect(page.resources).toEqual([])
      expect(page.activities.map((activity) => activity.href)).toEqual([
        `${origin}/mod/url/view.php?id=1`,
      ])
    })
  })
})
