import { expect, it } from "vitest"
import { amoReleaseNotes, AMO_RELEASE_NOTES_MAX_LENGTH } from "../scripts/release/amo-metadata"

const tag = "v1.60.0"
const link = "https://github.com/marcelreppi/moodle-buddy/releases/tag/v1.60.0"
const bullet = (name: string) => `- ${name} ${"x".repeat(900)}`

it("keeps release notes that addons.mozilla.org accepts", () => {
  const notes = "x".repeat(AMO_RELEASE_NOTES_MAX_LENGTH)
  expect(amoReleaseNotes(notes, tag)).toBe(notes)
})

it("shortens longer release notes to whole bullets and links to the rest", () => {
  const notes = ["## Added", "", bullet("one"), bullet("two"), bullet("three"), bullet("four")]
  expect(amoReleaseNotes(notes.join("\n"), tag)).toBe(
    [...notes.slice(0, 5), "", `Complete release notes: ${link}`].join("\n")
  )
})

it("drops a heading whose bullets did not fit", () => {
  const added = ["## Added", "", bullet("one"), bullet("two"), bullet("three")]
  const notes = [...added, "", "## Fixed", "", bullet("four")]
  expect(amoReleaseNotes(notes.join("\n"), tag)).toBe(
    [...added, "", `Complete release notes: ${link}`].join("\n")
  )
})

it("still links to the release when not even the first line fits", () => {
  const notes = "x".repeat(AMO_RELEASE_NOTES_MAX_LENGTH + 1)
  expect(amoReleaseNotes(notes, tag)).toBe(`Complete release notes: ${link}`)
})
