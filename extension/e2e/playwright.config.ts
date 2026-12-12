import { defineConfig } from "@playwright/test"

import { usesDefaultFixtures } from "./support/site"

const isCI = Boolean(process.env.CI)

export default defineConfig({
  testDir: "./tests",
  // The scenarios know the pages of this repository. Any other collection of saved pages
  // (MB_E2E_FIXTURES) only goes through the generic smoke flow.
  testMatch: usesDefaultFixtures() ? "**/*.spec.ts" : "**/smoke.spec.ts",
  outputDir: "./test-results",
  globalSetup: "./support/globalSetup.ts",
  // Every test starts its own browser with a fresh profile, so tests are independent
  fullyParallel: true,
  workers: 2,
  forbidOnly: isCI,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: isCI
    ? [["list"], ["github"], ["html", { outputFolder: "./playwright-report", open: "never" }]]
    : [["list"]],
  use: {
    headless: true,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
})
