import { expect, test } from "@playwright/test"
import { existsSync, readFileSync } from "node:fs"

const ORIGIN = "https://moodlebuddy.com"
const OUTPUT = ".output/public"
const MAX_TITLE_LENGTH = 60
const MAX_DESCRIPTION_LENGTH = 160
const HIDDEN_PAGES = ["/install", "/uninstall"]
const GUIDES = { en: "/download-moodle-files", de: "/de/moodle-dateien-herunterladen" }

const sitemap = readFileSync(`${OUTPUT}/sitemap.xml`, "utf8")
const sitemapUrls = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((match) => match[1])

async function openGeneratedPage(page, path) {
  const html = readFileSync(`${OUTPUT}${path}/index.html`, "utf8")
  await page.route("**/*", (route) => route.abort())
  await page.setContent(html, { waitUntil: "domcontentloaded" })
}

const getContent = (page, selector) => page.locator(selector).getAttribute("content")

test.use({ javaScriptEnabled: false })

for (const url of sitemapUrls) {
  test(`${url} can be found and described by search engines`, async ({ page }) => {
    await openGeneratedPage(page, new URL(url).pathname)

    const title = await page.locator("head title").textContent()
    const description = await getContent(page, 'meta[name="description"]')
    expect(title.length).toBeLessThanOrEqual(MAX_TITLE_LENGTH)
    expect(description.length).toBeLessThanOrEqual(MAX_DESCRIPTION_LENGTH)

    expect(await getContent(page, 'meta[property="og:title"]')).toBe(title)
    expect(await getContent(page, 'meta[property="og:description"]')).toBe(description)
    expect(await getContent(page, 'meta[property="og:url"]')).toBe(url)
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", url)
    await expect(page.locator('meta[name="robots"]')).toHaveCount(0)
    await expect(page.locator("h1")).toHaveCount(1)
  })
}

for (const path of HIDDEN_PAGES) {
  test(`${path} stays out of search engines`, async ({ page }) => {
    await openGeneratedPage(page, path)
    expect(await getContent(page, 'meta[name="robots"]')).toBe("noindex")
    expect(sitemapUrls).not.toContain(ORIGIN + path)
  })
}

for (const [language, path] of Object.entries(GUIDES)) {
  test(`the ${language} guide names its language and its translation`, async ({ page }) => {
    await openGeneratedPage(page, path)
    await expect(page.locator("html")).toHaveAttribute("lang", language)
    for (const [otherLanguage, otherPath] of Object.entries(GUIDES)) {
      await expect(
        page.locator(`link[rel="alternate"][hreflang="${otherLanguage}"]`)
      ).toHaveAttribute("href", ORIGIN + otherPath)
    }
  })
}

test("internal links lead to existing pages", async ({ page }) => {
  for (const url of sitemapUrls) {
    await openGeneratedPage(page, new URL(url).pathname)
    const links = await page
      .locator('a[href^="/"]')
      .evaluateAll((anchors) => anchors.map((anchor) => anchor.getAttribute("href")))
    for (const link of links) {
      const { pathname } = new URL(link, ORIGIN)
      expect(existsSync(`${OUTPUT}${pathname}/index.html`), `${link} on ${url}`).toBe(true)
    }
  }
})
