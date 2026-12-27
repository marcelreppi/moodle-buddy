import { expect, it } from "vitest"
import { normalizePage } from "../../scripts/moodle-matrix/lib/normalize.mjs"

const context = { sesskey: "abcdefghij", capturedAt: 1_765_000_000 }
const mobileLink = (version: string) =>
  `<a href="https://download.moodle.org/mobile?version=${version}&amp;lang=en">Get the app</a>`

it.each(["2026121500", "2026100502.01", "2026100502.02"])(
  "captures the same page in every weekly build, e.g. %s",
  (version) => {
    expect(normalizePage(mobileLink(version), context)).toBe(mobileLink("0"))
  }
)
