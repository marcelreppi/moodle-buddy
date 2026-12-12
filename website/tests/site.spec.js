import { readFileSync } from "node:fs"
import { test, expect } from "@playwright/test"
import AxeBuilder from "@axe-core/playwright"
import { origin, setup, stats } from "./site.js"

for (const path of ["/", "/install", "/uninstall", "/privacy"]) {
  test("accessible page and valid local links " + path, async ({ page }) => {
    await setup(page, { stats })
    await page.goto(origin + path)
    await page.waitForFunction(() => window.umami)
    const links = await page.locator("a[href]").evaluateAll((els) => els.map((el) => el.href))
    for (const link of links) {
      const url = new URL(link)
      if (url.origin === origin) {
        expect(["/", "/privacy", "/install", "/uninstall"]).toContain(url.pathname)
        const html = readFileSync(".output/public" + url.pathname + "/index.html", "utf8")
        if (url.hash) expect(html).toContain('id="' + url.hash.slice(1) + '"')
      } else {
        expect(["https:", "mailto:", "whatsapp:"]).toContain(url.protocol)
      }
    }
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze()
    expect(
      result.violations.map((v) => [v.id, v.nodes.map((n) => [n.target, n.failureSummary])])
    ).toEqual([])
  })
}

test("folder demo and rating links work on a small phone", async ({ page }) => {
  await setup(page, { stats })
  await page.setViewportSize({ width: 320, height: 680 })
  await page.goto(origin)
  await expect(page.locator('[data-umami-event="firefox-rating"]')).toContainText("999 users")
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await page.getByText("Show naming options").click()
  await page.getByLabel("Add course shortcut").check()
  await expect(page.locator(".demo-tree")).toContainText("LA1")
  await page.getByLabel("Per course", { exact: true }).check()
  await expect(page.getByLabel("Number sections")).toBeDisabled()
})

test("last good ratings survive an outage and stay separate from download events", async ({
  page,
}) => {
  await setup(page, { stats })
  await page.goto(origin)
  const rating = page.locator('[data-umami-event="chrome-rating"]')
  await expect(rating).toContainText("456 ratings")
  await page.route("**/api/store-stats", (route) => route.abort())
  await page.reload()
  await expect(rating).toContainText("456 ratings")
  await expect(page.locator('[data-umami-event="chrome-download"]')).toHaveCount(2)
})
