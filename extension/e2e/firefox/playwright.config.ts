import { defineConfig } from "@playwright/test"

const isCI = Boolean(process.env.CI)

export default defineConfig({
  testDir: "./tests",
  outputDir: "../test-results/firefox",
  globalSetup: "./support/globalSetup.ts",
  workers: 1,
  forbidOnly: isCI,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 30_000 },
  reporter: isCI ? [["list"], ["github"]] : [["list"]],
})
