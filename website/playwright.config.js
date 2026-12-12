import { defineConfig } from "@playwright/test"

export default defineConfig({
  workers: 2,
  testDir: "./tests",
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    {
      name: "firefox",
      testIgnore: ["**/screenshots.spec.js", "**/store.spec.js"],
      use: { browserName: "firefox" },
    },
  ],
})
