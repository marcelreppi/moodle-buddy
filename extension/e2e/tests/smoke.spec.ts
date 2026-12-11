import { expect, test } from "../support/fixtures"
import { getFixtureDir, loadSite } from "../support/site"

/**
 * Generic check for every saved page of the fixture directory: the page is detected as what it
 * is, the scan finishes without an error and the popup has something to show.
 *
 * It knows nothing about the content of the pages, so it also runs against any other directory of
 * saved Moodle pages: MB_E2E_FIXTURES=/path/to/pages npm run test:e2e
 */
const site = loadSite()
const allowEmptyPages = process.env.MB_E2E_ALLOW_EMPTY === "1"

test.describe(`smoke: ${site.hasManifest ? "pages of site.json" : "saved pages"}`, () => {
  test("the fixture directory contains pages", () => {
    expect(site.pages.length, `HTML pages in ${getFixtureDir()}`).toBeGreaterThan(0)
  })

  for (const sitePage of site.pages) {
    test(`${sitePage.file} is handled as ${sitePage.type} page`, async ({ extension }) => {
      const page = await extension.openMoodlePage(sitePage.path)
      const popup = await extension.openPopup(page)
      await expect(popup.loadingSpinner).toBeHidden()

      if (sitePage.type === "unsupported") {
        await expect(popup.unsupportedView).toBeVisible()
        await expect(popup.errorView).toBeHidden()
        return
      }

      await expect(popup.unsupportedView).toBeHidden()
      let items: number

      if (sitePage.type === "dashboard") {
        await expect(
          popup.page
            .getByRole("button", { name: "Download all" })
            .or(popup.page.getByText("No courses found"))
            .or(popup.errorView)
        ).toBeVisible({ timeout: 45_000 })
        items = await popup.courseCards.count()
      } else {
        await expect(popup.resourceSummary.or(popup.errorView)).toBeVisible({ timeout: 45_000 })
        await expect(popup.errorView).toBeHidden()
        const scanResult = (await extension.messages("SCAN_RESULT")).pop()
        items =
          (scanResult?.resources?.length ?? 0) +
          (scanResult?.activities?.length ?? 0) +
          (scanResult?.videoResources?.length ?? 0)
        expect(items).toBeGreaterThanOrEqual(await popup.waitForScan())
      }

      await expect(popup.errorView).toBeHidden()
      test.info().annotations.push({ type: "items", description: String(items) })
      if (!sitePage.allowEmpty && !allowEmptyPages) {
        expect(items, "courses, resources and activities found on the page").toBeGreaterThan(0)
      }
    })
  }
})
