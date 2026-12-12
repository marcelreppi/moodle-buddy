import { defineConfig } from "@playwright/test"

import { loadRealMoodle } from "./support/realMoodle"

const moodle = loadRealMoodle()

export default defineConfig<{ hostRules: string[] }>({
  testDir: "./tests",
  outputDir: "../test-results/real-moodle",
  globalSetup: "./support/globalSetup.ts",
  // Every test starts its own browser with a fresh profile and logs in again. No test changes
  // the site, so they can share it.
  fullyParallel: true,
  workers: 2,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  use: {
    headless: true,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    // The Moodle host leads to the real site. Everything else still ends at the fake server,
    // which plays the backend of the extension, so nothing reaches the internet.
    hostRules: [`MAP ${new URL(moodle.origin).host} 127.0.0.1:${moodle.port}`],
  },
})
