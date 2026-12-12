import { chromium } from "@playwright/test"

import checkTestBuild from "../../support/globalSetup"
import { loadRealMoodle, logIn } from "./realMoodle"

/**
 * A Moodle that was installed a minute ago still has to compile its theme, scripts and
 * language files, which takes longer than a test may. One visit as the student gets that done
 * before the first test starts.
 */
export default async function globalSetup(): Promise<void> {
  checkTestBuild()

  const moodle = loadRealMoodle()
  const browser = await chromium.launch({
    args: [
      // Only the site can be reached
      `--host-resolver-rules=MAP ${new URL(moodle.origin).host} 127.0.0.1:${moodle.port}, MAP * ~NOTFOUND`,
    ],
  })
  try {
    const page = await browser.newPage()
    page.setDefaultTimeout(300_000)
    page.setDefaultNavigationTimeout(300_000)
    await logIn(page, moodle)
    for (const course of Object.values(moodle.manifest.courses)) {
      await page.goto(`${moodle.origin}/course/view.php?id=${course.id}`)
    }
  } finally {
    await browser.close()
  }
}
