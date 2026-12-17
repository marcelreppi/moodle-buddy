/**
 * Takes a picture of the design lab: node scripts/lab-shot.mjs <out.png> [query of the lab]
 *
 * Example: node scripts/lab-shot.mjs slate.png "design=slate&theme=dark&frames=course,dashboard"
 * Needs `npm run build:lab` first.
 */
import { chromium } from "@playwright/test"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const LAB_DIR = process.env.LAB_DIR ?? "build-lab"
const LAB_PAGE = path.join(ROOT, LAB_DIR, "lab", "index.html")
const VIEWPORT = { width: 1800, height: 4000 }
const SETTLE_MS = 4500

const [outFile, labQuery = ""] = process.argv.slice(2)
if (!outFile) {
  console.error("Usage: node scripts/lab-shot.mjs <out.png> [query of the lab]")
  process.exit(2)
}

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: VIEWPORT })
page.on("pageerror", (error) => console.error(`Page error: ${error.message}`))
page.on("console", (message) => {
  if (message.type() === "error") console.error(`Console error: ${message.text()}`)
})
await page.goto(`${pathToFileURL(LAB_PAGE)}?${labQuery}`)
await page.waitForTimeout(SETTLE_MS)
await page.locator("main").screenshot({ path: outFile })
await browser.close()
console.log(`Saved ${outFile}`)
