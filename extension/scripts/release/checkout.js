const { execFileSync } = require("node:child_process")
const fs = require("node:fs")
const path = require("node:path")

const EXTENDED_SUITE = "moodle-buddy-tests"

function git(root, ...args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: "pipe" })
}

function dryRunCheckout(root, directory) {
  const repository = path.dirname(root)
  const checkout = path.join(directory, "checkout")
  git(repository, "clone", "--no-checkout", "--shared", "--quiet", "--", repository, checkout)
  git(checkout, "config", "user.name", "Release preview")
  git(checkout, "config", "user.email", "preview@example.invalid")
  git(checkout, "config", "commit.gpgsign", "false")

  git(checkout, "read-tree", "HEAD")
  const files = git(repository, "ls-files", "--cached", "--others", "--exclude-standard", "-z")
  for (const file of files.split("\0").filter(Boolean)) {
    const source = path.join(repository, file)
    const target = path.join(checkout, file)
    if (!fs.lstatSync(source, { throwIfNoEntry: false })) continue
    fs.cpSync(source, target, { verbatimSymlinks: true })
  }
  git(checkout, "add", "-A")
  if (git(checkout, "status", "--porcelain")) {
    git(checkout, "commit", "-m", "Snapshot local changes for release preview")
  }
  const extension = path.join(checkout, "extension")
  const suite = path.join(root, EXTENDED_SUITE)
  if (fs.existsSync(path.join(suite, "package.json"))) {
    fs.cpSync(suite, path.join(extension, EXTENDED_SUITE), {
      recursive: true,
      filter: (file) => ![".git", "node_modules"].includes(path.basename(file)),
    })
  }
  return extension
}

function exportPreview(root, destination) {
  for (const name of ["chrome", "firefox", "release"]) {
    const target = path.join(destination, "dist", name)
    fs.rmSync(target, { recursive: true, force: true })
    fs.cpSync(path.join(root, "dist", name), target, { recursive: true })
  }
  console.log(`Release notes: ${path.join(destination, "dist/release/release-notes.md")}`)
  console.log(
    `Open in a browser: ${path.join(destination, "dist/chrome/pages/update/update.html")}`
  )
}

module.exports = { dryRunCheckout, exportPreview }
