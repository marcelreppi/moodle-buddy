/**
 * A real Moodle for the browser tests.
 *
 * `npm run test:e2e:moodle -- <version>` installs a Moodle of that version from Moodle's own
 * source, seeds it through Moodle's own generators (scripts/moodle-matrix/seed) and describes
 * the running site in a file. The tests of this directory read that file. They never look at
 * what the extension finds to decide what is right: what a student must get comes from the
 * seed definition and from the ids and file addresses that Moodle reported while seeding.
 */
import fs from "node:fs"

import type { Page } from "@playwright/test"

import { test as base, expect } from "../../support/fixtures"
import type { Extension } from "../../support/extension"
import type { Manifest, SeedCourse } from "../../../test/moodle-matrix/seed"

export interface RealMoodle {
  /** Version id of scripts/moodle-matrix/versions.json, e.g. "4.5" */
  version: string
  /** Address the site answers under, e.g. http://moodle.example.edu */
  origin: string
  /** Local port the site is published on */
  port: number
  users: Record<"student" | "teacher", { username: string; password: string }>
  /** What the seeder created: ids, section names and file addresses as Moodle reports them */
  manifest: Manifest
}

export function loadRealMoodle(): RealMoodle {
  const file = process.env.MB_REAL_MOODLE
  if (!file || !fs.existsSync(file)) {
    throw new Error(
      "These tests need a running Moodle. Start them with " +
        '"npm run test:e2e:moodle -- <version>" (see e2e/README.md).'
    )
  }
  return JSON.parse(fs.readFileSync(file, "utf8"))
}

/** Version as a number that can be compared: "4.5" -> 405, "3.11" -> 311, "main" -> Infinity. */
export function versionNumber(version: string): number {
  const match = version.match(/^(\d+)\.(\d+)$/)
  return match ? Number(match[1]) * 100 + Number(match[2]) : Infinity
}

/** Logs the seeded student in through Moodle's login form. */
export async function logIn(page: Page, moodle: RealMoodle): Promise<void> {
  const { username, password } = moodle.users.student
  // Newer versions rebuild the password field once their scripts have loaded, which empties
  // it. The form is only filled in when the page has come to rest.
  await page.goto(`${moodle.origin}/login/index.php`, { waitUntil: "networkidle" })
  await page.locator("#username").fill(username)
  await page.locator("#password").fill(password)
  await expect(page.locator("#password")).toHaveValue(password)
  await page.locator("#loginbtn").click()
  await page.waitForURL((url) => !url.pathname.startsWith("/login/"))
}

/** The seeded student, logged in through Moodle's login form in the browser of the test. */
export class Student {
  constructor(
    private moodle: RealMoodle,
    private extension: Extension
  ) {}

  async logIn(): Promise<void> {
    const page = await this.extension.context.newPage()
    await logIn(page, this.moodle)
    await page.close()
  }

  /** Ends the session the way a timeout does: the browser keeps its pages, Moodle forgets them. */
  async loseSession(): Promise<void> {
    await this.extension.context.clearCookies()
  }

  /** Opens a page of the site, e.g. `/course/view.php?id=2`, and waits for the extension. */
  async open(pathAndQuery: string): Promise<Page> {
    const page = await this.extension.context.newPage()
    await page.goto(new URL(pathAndQuery, this.moodle.origin).href)
    await this.extension.waitForContentScript(page)
    return page
  }

  openCourse(key: SeedCourse["key"]): Promise<Page> {
    return this.open(`/course/view.php?id=${this.moodle.manifest.courses[key].id}`)
  }
}

interface Fixtures {
  realMoodle: RealMoodle
  /** Already logged in */
  student: Student
}

export const test = base.extend<Fixtures>({
  realMoodle: async ({}, use) => {
    await use(loadRealMoodle())
  },

  student: async ({ realMoodle, extension }, use) => {
    const student = new Student(realMoodle, extension)
    await student.logIn()
    await use(student)
  },
})

export { expect }
