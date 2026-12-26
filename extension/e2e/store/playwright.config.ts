import { defineConfig } from "@playwright/test"
import { usesDefaultFixtures } from "../support/site"

if (!usesDefaultFixtures()) throw new Error("Unset MB_E2E_FIXTURES to use the public demo data")

export default defineConfig({
  globalSetup: "../support/globalSetup.ts",
  outputDir: "../test-results/store",
  use: { deviceScaleFactor: 2 },
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: "list",
})
