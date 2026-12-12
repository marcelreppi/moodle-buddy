import { test, expect } from "@playwright/test"
import { origin, setup, stats } from "./site.js"
for (const width of [390, 1440]) {
  test("homepage layout " + width, async ({ page }) => {
    await setup(page, { stats })
    await page.setViewportSize({ width, height: 844 })
    await page.emulateMedia({
      colorScheme: width === 390 ? "dark" : "light",
      reducedMotion: "reduce",
    })
    await page.goto(origin)
    await expect(page.locator('[data-umami-event="chrome-rating"]')).toContainText("456 ratings")
    await page.evaluate(() => document.fonts.ready)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await expect(page).toHaveScreenshot("homepage-" + width + ".png", {
      fullPage: true,
      maxDiffPixelRatio: 0.01,
    })
  })
}
