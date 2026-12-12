import fs from "node:fs"
import path from "node:path"

import { EXTENSION_DIR } from "./fixtures"
import { listFiles } from "./extension"

/** The backend URL of the real extension, if this checkout knows it. */
function readRealApiUrl(): string | undefined {
  const envFile = path.resolve(__dirname, "..", "..", ".env")
  if (!fs.existsSync(envFile)) return undefined

  const match = fs.readFileSync(envFile, "utf8").match(/^\s*API_URL\s*=\s*["']?([^"'\s#]+)/m)
  return match?.[1]
}

export default function globalSetup(): void {
  const manifestPath = path.join(EXTENSION_DIR, "manifest.json")
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`No test build found in ${EXTENSION_DIR}. Run "npm run build:test" first.`)
  }

  // The test build must not be able to reach the real backend
  const realApiUrl = readRealApiUrl()
  const scripts = listFiles(EXTENSION_DIR).filter((file) => file.endsWith(".js"))
  let sendsToTestBackend = false
  for (const script of scripts) {
    const source = fs.readFileSync(path.join(EXTENSION_DIR, script), "utf8")
    if (realApiUrl && source.includes(realApiUrl)) {
      throw new Error(`${script} of the test build contains the real backend URL`)
    }
    sendsToTestBackend ||= source.includes("http://backend.moodlebuddy.test")
  }

  if (!sendsToTestBackend) {
    throw new Error(
      `${EXTENSION_DIR} is not a test build: it does not send tracking to the test backend`
    )
  }
}
