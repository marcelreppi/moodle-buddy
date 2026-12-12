import fs from "node:fs"
import path from "node:path"

import { expect } from "@playwright/test"

import type { Extension } from "../../support/extension"
import type { BackendCall, FakeMoodle } from "../../support/fakeMoodle"

/**
 * What a download has to leave behind: the path of every file below the download directory
 * and its content. For the archive of a folder the names of the files inside are given.
 */
export type ExpectedDownloads = Record<string, Buffer | { archiveOf: string[] }>

/**
 * Checks that exactly the expected files were saved and that each of them holds the bytes that
 * were uploaded to Moodle. A login page or an error page saved under the name of a file would
 * fail here.
 */
export async function expectSaved(extension: Extension, expected: ExpectedDownloads) {
  await extension.expectDownloads(Object.keys(expected))

  for (const [file, content] of Object.entries(expected)) {
    const saved = fs.readFileSync(path.join(extension.downloadsDir, file))
    if (Buffer.isBuffer(content)) {
      expect(saved.equals(content), `${file} holds the uploaded bytes`).toBe(true)
    } else {
      // A ZIP archive lists the names of its files in plain bytes
      expect(saved.subarray(0, 4).toString("latin1"), `${file} is a ZIP archive`).toBe("PK\x03\x04")
      for (const name of content.archiveOf) {
        expect(saved.includes(Buffer.from(name)), `${file} contains ${name}`).toBe(true)
      }
    }
  }
}

/** The statistics the extension reports to its backend when a download has ended. */
export async function downloadReport(moodle: FakeMoodle): Promise<BackendCall["payload"]> {
  const reports = () => moodle.backendCalls.filter((call) => call.path === "/download")
  await expect.poll(() => reports().length, { message: "download reports" }).toBe(1)
  return reports()[0].payload
}
