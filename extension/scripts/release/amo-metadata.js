const { REPOSITORY } = require("./pull-request")

// addons.mozilla.org answers a longer text with HTTP 400, after the GitHub release exists
const AMO_RELEASE_NOTES_MAX_LENGTH = 3000

function withoutTrailingHeadings(lines) {
  const lastTextLine = lines.findLastIndex((line) => line.trim() && !line.startsWith("#"))
  return lines.slice(0, lastTextLine + 1)
}

function amoReleaseNotes(releaseNotes, tag) {
  if (releaseNotes.length <= AMO_RELEASE_NOTES_MAX_LENGTH) return releaseNotes

  const link = `\n\nComplete release notes: https://github.com/${REPOSITORY}/releases/tag/${tag}`
  const availableLength = AMO_RELEASE_NOTES_MAX_LENGTH - link.length
  const completeLines = releaseNotes
    .slice(0, availableLength + 1)
    .split("\n")
    .slice(0, -1)
  return `${withoutTrailingHeadings(completeLines).join("\n")}${link}`.trim()
}

module.exports = { amoReleaseNotes, AMO_RELEASE_NOTES_MAX_LENGTH }
