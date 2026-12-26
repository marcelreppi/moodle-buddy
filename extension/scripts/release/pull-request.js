const { execFileSync } = require("node:child_process")
const { prepareRelease, releaseType } = require("./prepare")

const MAIN = "main"
const REPOSITORY = "marcelreppi/moodle-buddy"

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8" }).trim()
}

function releaseBranch(version) {
  return `release/v${version}`
}

function checkMain(commit) {
  const origin = git("remote", "get-url", "origin")
  const repository = origin
    .replace(/^(https:\/\/github.com\/|git@github.com:|ssh:\/\/git@github.com\/)/, "")
    .replace(/\.git$/, "")
  if (repository !== REPOSITORY) throw new Error(`Expected origin to point to ${REPOSITORY}`)
  const ref =
    process.env.GITHUB_ACTIONS === "true" ? process.env.GITHUB_REF : git("symbolic-ref", "HEAD")
  const mainRef = `refs/heads/${MAIN}`
  if (ref !== mainRef) throw new Error("Run from main only")
  if (git("status", "--porcelain")) throw new Error("Release requires a clean working tree")
  if (process.env.GITHUB_EVENT_NAME === "pull_request") {
    if (commit !== process.env.MERGED_COMMIT) throw new Error("Expected the merged commit")
    return
  }
  const [remoteCommit] = git("ls-remote", "--exit-code", "origin", mainRef).split("\t")
  if (remoteCommit !== commit) throw new Error("HEAD must match origin/main")
}

function openReleasePR(root, version, env) {
  checkMain(git("rev-parse", "HEAD"))
  const branch = releaseBranch(version)
  const github = { ...process.env, ...env }
  execFileSync("gh", ["auth", "status", "--active"], { env: github, stdio: "inherit" })
  const initial = git("branch", "--show-current")
  git("switch", "-c", branch)
  try {
    prepareRelease(root, version)
  } catch (error) {
    if (initial) git("switch", initial)
    else git("switch", "--detach")
    git("branch", "-d", branch)
    throw error
  }
  git("push", "--set-upstream", "origin", branch)
  execFileSync(
    "gh",
    [
      "pr",
      "create",
      "--repo",
      REPOSITORY,
      "--base",
      MAIN,
      "--head",
      branch,
      "--title",
      `Release v${version}`,
      "--body-file",
      `release-notes/v${version}.md`,
    ],
    { env: github, stdio: "inherit" }
  )
}

function checkReleasePR(prs, commit, version, previous) {
  const branch = releaseBranch(version)
  const merged = prs.some(
    (pr) =>
      pr.merged_at &&
      pr.merge_commit_sha === commit &&
      pr.base.ref === MAIN &&
      pr.base.repo.full_name === REPOSITORY &&
      pr.head.ref === branch &&
      pr.head.repo?.full_name === REPOSITORY
  )
  if (!merged)
    throw new Error(`Expected a merged ${branch} PR from ${REPOSITORY} into main at ${commit}`)
  releaseType(previous, version)
}

function checkPublication(commit, version, env) {
  checkMain(commit)
  const pages = (endpoint) =>
    JSON.parse(
      execFileSync("gh", ["api", "--paginate", "--slurp", `repos/${REPOSITORY}/${endpoint}`], {
        env: { ...process.env, ...env },
        encoding: "utf8",
        maxBuffer: 16 * 1024 * 1024,
      })
    ).flat()
  const previous = JSON.parse(git("show", `${commit}^1:extension/package.json`)).version
  checkReleasePR(pages(`commits/${commit}/pulls`), commit, version, previous)
  if (pages("releases").some((release) => release.tag_name === `v${version}`)) {
    throw new Error(`GitHub release v${version} already exists`)
  }
}

module.exports = { openReleasePR, checkPublication, checkReleasePR, REPOSITORY }
