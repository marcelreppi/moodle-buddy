import { expect, type Locator, type Page } from "@playwright/test"

import type { PageScanResultMessage } from "../../src/types"
import type { Extension } from "./extension"

interface Point {
  x: number
  y: number
}

export interface ListedResource {
  name: string
  href: string
}

/** The popup, driven through the texts and controls a user sees. */
const MOUSE_STEPS_OF_A_DRAG = 10
const MOUSE_SLIP_IN_PIXELS = 2
// A few letters into the search text
const SEARCH_TEXT_START_PX = 20

export class PopupPage {
  constructor(
    readonly page: Page,
    private extension: Extension
  ) {}

  /** Shown on course, section and activity pages */
  get resourceSummary(): Locator {
    return this.page.locator("span", { hasText: "available for download" }).first()
  }

  get unsupportedView(): Locator {
    return this.page.getByText("This is an unsupported webpage.")
  }

  get errorView(): Locator {
    return this.page.getByText("Oops... something went wrong!")
  }

  get loadingSpinner(): Locator {
    return this.page.locator("svg.my-10")
  }

  get downloadButton(): Locator {
    return this.page.getByRole("button", { name: "Download", exact: true })
  }

  get onlyNewCheckbox(): Locator {
    return this.page.getByLabel("Download only new or updated resources")
  }

  get filesCheckbox(): Locator {
    return this.page.getByLabel(/\d+ file\(s\)/)
  }

  get foldersCheckbox(): Locator {
    return this.page.getByLabel(/\d+ folder\(s\)/)
  }

  /** Stays after a download in which Moodle answered a file with its login page */
  get loginRequiredHint(): Locator {
    return this.page.getByRole("alert").filter({ hasText: "Moodle asked you to log in again" })
  }

  get backgroundScanLoginHint(): Locator {
    return this.page
      .getByRole("alert")
      .filter({ hasText: "could not check your courses for updates" })
  }

  /** Waits for the scan of a course, section or activity page and returns the resource count. */
  async waitForScan(): Promise<number> {
    await expect(this.resourceSummary).toBeVisible()
    const text = await this.resourceSummary.innerText()
    return Number(text.match(/\d+/)?.[0])
  }

  /** The scan result that the content script sent to the popup. */
  async scanResult(): Promise<PageScanResultMessage> {
    await this.waitForScan()
    const results = await this.extension.messages("SCAN_RESULT")
    expect(results.length, "SCAN_RESULT messages").toBeGreaterThan(0)
    return results[results.length - 1]
  }

  get searchField(): Locator {
    return this.page.getByPlaceholder("Search by name, or type:pdf")
  }

  get clearSearchButton(): Locator {
    return this.page.getByRole("button", { name: "Clear search" })
  }

  async openDetailedSelection(): Promise<void> {
    await this.page.getByText("Detailed", { exact: true }).click()
    await expect(this.searchField).toBeVisible()
  }

  private async listResources(heading: "Files" | "Folders"): Promise<ListedResource[]> {
    const group = this.page.locator("label.category", { hasText: heading }).locator("..")
    return group.locator("label.resource").evaluateAll((labels) =>
      labels.map((label) => ({
        name: label.querySelector("span.resource")?.textContent?.trim() ?? "",
        href: (label as HTMLElement).dataset.href ?? "",
      }))
    )
  }

  /** The name and the description of the type icon of everything on the "Detailed" tab. */
  async listedResourceTypes(): Promise<[name: string, type: string][]> {
    return this.page
      .locator("label.resource")
      .evaluateAll((labels) =>
        labels.map((label) => [
          label.querySelector("span.resource")?.textContent?.trim() ?? "",
          label.querySelector("[role=img]")?.getAttribute("aria-label") ?? "",
        ])
      )
  }

  /** Files as listed on the "Detailed" tab. */
  async listedFiles(): Promise<ListedResource[]> {
    return this.listResources("Files")
  }

  /** Folders as listed on the "Detailed" tab. */
  async listedFolders(): Promise<ListedResource[]> {
    return this.listResources("Folders")
  }

  private listedResource(name: string): Locator {
    return this.page.locator("label.resource", { has: this.page.getByText(name, { exact: true }) })
  }

  /** Ticks one resource on the "Detailed" tab. */
  async selectResource(name: string): Promise<void> {
    await this.listedResource(name).locator("input[type=checkbox]").check()
  }

  async isResourceSelected(name: string): Promise<boolean> {
    return this.listedResource(name).locator("input[type=checkbox]").isChecked()
  }

  async selectAllListedResources(): Promise<void> {
    await this.page.getByRole("checkbox", { name: "All", exact: true }).check()
  }

  private async nameOfListedResource(name: string): Promise<Point> {
    const box = await this.listedResource(name).locator("span.resource").boundingBox()
    if (box === null) {
      throw new Error(`The resource ${name} is not listed`)
    }

    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }

  private async drag(start: Point, end: Point): Promise<void> {
    await this.page.mouse.move(start.x, start.y)
    await this.page.mouse.down()
    await this.page.mouse.move(end.x, end.y, { steps: MOUSE_STEPS_OF_A_DRAG })
    await this.page.mouse.up()
  }

  /** Presses the mouse on one resource, moves it to another one and releases it there. */
  async dragOverResources(from: string, to: string): Promise<void> {
    await this.drag(await this.nameOfListedResource(from), await this.nameOfListedResource(to))
  }

  /** Marks the search text with the mouse and releases it over a resource below the field. */
  async markSearchTextUntil(name: string): Promise<void> {
    const box = await this.searchField.boundingBox()
    if (box === null) {
      throw new Error("The search field is not shown")
    }

    const searchText = { x: box.x + SEARCH_TEXT_START_PX, y: box.y + box.height / 2 }
    await this.drag(searchText, await this.nameOfListedResource(name))
    const markedText = await this.page.evaluate(() => getSelection()?.toString())
    expect(markedText, "marked search text").not.toBe("")
  }

  /** Clicks a resource the way a hand does: the mouse moves a little while it is pressed. */
  async clickResourceWithUnsteadyHand(name: string): Promise<void> {
    const { x, y } = await this.nameOfListedResource(name)
    await this.page.mouse.move(x, y)
    await this.page.mouse.down()
    await this.page.mouse.move(x + MOUSE_SLIP_IN_PIXELS, y)
    await this.page.mouse.up()
  }

  /**
   * Clicks "Download" and waits until the popup reports that all files are done. The popup shows
   * "Done!" for three seconds and then brings the "Download" button back; either one counts, so a
   * slow machine cannot miss the moment. A download that hangs shows neither.
   */
  async download(): Promise<void> {
    await this.downloadButton.click()
    await expect(this.downloadButton).toBeHidden()
    await expect(this.page.getByText("Done!").or(this.downloadButton)).toBeVisible({
      timeout: 30_000,
    })
  }

  get courseCards(): Locator {
    return this.page.locator("div.border.rounded-md")
  }

  courseCard(courseName: string): Locator {
    return this.courseCards.filter({ hasText: courseName })
  }

  /** Waits for the dashboard scan and returns the course names in the order they are shown. */
  async waitForCourses(): Promise<string[]> {
    await expect(this.page.getByRole("button", { name: "Download all" })).toBeVisible()
    return this.courseCards.evaluateAll((cards) =>
      cards.map((card) => card.querySelector("div > div")?.firstChild?.textContent?.trim() ?? "")
    )
  }
}
