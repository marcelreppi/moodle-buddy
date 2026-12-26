const fs = require("node:fs")
const path = require("node:path")
const MarkdownIt = require("markdown-it")
const { version } = require("../../package.json")

const ROOT = path.resolve(__dirname, "../..")
const NOTES_FILE = path.join(ROOT, "release-notes", `v${version}.md`)
const UPDATE_PAGE = "pages/update/update.html"
const PLACEHOLDER = "<!-- release-notes -->"
const markdown = new MarkdownIt({ html: false }).disable("image")

function renderUpdatePage(template) {
  const notes = fs.readFileSync(NOTES_FILE, "utf8").trim()
  if (!notes) throw new Error(`Empty release notes for ${version}`)
  if (!template.includes(PLACEHOLDER)) throw new Error("Missing release notes placeholder")
  return template
    .replaceAll("{{version}}", version)
    .replace(PLACEHOLDER, () => markdown.render(notes))
}

module.exports = { renderUpdatePage, UPDATE_PAGE }
