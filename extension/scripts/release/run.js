const { execFileSync } = require("node:child_process")
const fs = require("node:fs")
const os = require("node:os")
const path = require("node:path")
const { extensionEnvironment, releaseCredentials } = require("./environment")
const { releasePlan } = require("./plan")
const { dryRunCheckout, exportPreview } = require("./checkout")
const { prepareRelease } = require("./prepare")

const SOURCE = path.resolve(__dirname, "../..")
const WEB_EXT = "web-ext@10.8.0"
const CHROME_ID = "nomahjpllnbcpbggnpiehiecfbjmcaeo"
const { openReleasePR, checkPublication, REPOSITORY } = require("./pull-request")

function run(command, args, env = {}, cwd = process.cwd()) {
  const childEnv = { ...process.env, ...env }
  // An outer npm exec --package makes nested npx treat web-ext@VERSION as a literal executable.
  for (const key of Object.keys(childEnv)) {
    if (key.toLowerCase() === "npm_config_package") delete childEnv[key]
  }
  execFileSync(command, args, { cwd, env: childEnv, stdio: "inherit" })
}

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8" }).trim()
}

function inTemporaryDirectory(action) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "moodle-buddy-"))
  try {
    action(directory)
  } finally {
    fs.rmSync(directory, { recursive: true, force: true })
  }
}

function bundlePath() {
  return path.join(process.env.RUNNER_TEMP, "prepared.bundle")
}

function checkoutPreparedCommit(base) {
  const expected = process.env.PREPARED_COMMIT
  if (!expected) return base
  git("fetch", bundlePath(), "HEAD")
  const commit = git("rev-parse", "FETCH_HEAD")
  if (commit !== expected || git("rev-parse", `${commit}^`) !== base) {
    throw new Error("Prepared commit does not match the preflight checkout")
  }
  git("checkout", "--detach", commit)
  return commit
}

function prepareIfNeeded(root, version, base, stage) {
  const current = JSON.parse(fs.readFileSync("package.json", "utf8")).version
  if (current === version) return base

  prepareRelease(root, version)
  const commit = git("rev-parse", "HEAD")
  if (stage) {
    git("bundle", "create", bundlePath(), "HEAD", `^${base}`)
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `prepared_commit=${commit}\n`)
  }
  return commit
}

function release(config, root) {
  process.chdir(root)
  const packages = path.join(root, "dist/release")
  const { version, publish, chrome, firefox, rollout, stage } = config
  const tag = `v${version}`
  const zip = (target) => path.join(packages, `moodle-buddy-${target}-${tag}.zip`)
  const base = git("rev-parse", "HEAD")
  let commit = base
  if (!publish && stage === "build") {
    commit = checkoutPreparedCommit(base)
  }
  const env = releaseCredentials(SOURCE, process.env)
  const needsBuildSettings = config.steps.includes("preflight") || config.steps.includes("build")
  const settings = needsBuildSettings ? extensionEnvironment(SOURCE, process.env) : undefined
  const githubEnv = { GH_REPO: REPOSITORY }
  if (env.GH_TOKEN) githubEnv.GH_TOKEN = env.GH_TOKEN
  const chromeEnv = { CWS_EXTENSION_ID: CHROME_ID }
  for (const key of [
    "CWS_PUBLISHER_ID",
    "CWS_SERVICE_ACCOUNT_KEY",
    "CWS_CLIENT_ID",
    "CWS_CLIENT_SECRET",
    "CWS_REFRESH_TOKEN",
  ]) {
    if (env[key]) chromeEnv[key] = env[key]
  }
  const firefoxEnv = { WEB_EXT_API_KEY: env.AMO_JWT_ISSUER, WEB_EXT_API_SECRET: env.AMO_JWT_SECRET }

  function checkStores() {
    const failedStores = []
    const checkStore = (name, args, storeEnv) => {
      console.log(`Checking the connection to ${name}`)
      try {
        run("node", args, storeEnv)
      } catch {
        failedStores.push(name)
      }
    }
    if (chrome) {
      checkStore("Chrome Web Store", ["scripts/release/chrome-web-store.js", "check"], chromeEnv)
    }
    if (firefox) {
      checkStore("addons.mozilla.org", ["scripts/release/amo-check.js"], firefoxEnv)
    }
    if (failedStores.length === 0) return

    const failure = `Store check failed for ${failedStores.join(" and ")}.`
    if (publish) throw new Error(`${failure} See the errors above.`)
    const warning = `${failure} Publishing would fail.`
    console.warn(`⚠ ${warning}`)
    if (process.env.GITHUB_ACTIONS === "true") {
      console.log(`::warning title=Store check::${warning}`)
    }
  }

  function preflight() {
    if (git("status", "--porcelain")) throw new Error("Release requires a clean working tree")
    if (!publish) commit = prepareIfNeeded(root, version, base, stage)
    run("node", ["scripts/release/preflight.js", version, ...(publish ? [] : ["--dry-run"])])
    if (publish) checkPublication(commit, version, githubEnv)
    if (stage) {
      checkStores()
      fs.appendFileSync(
        process.env.GITHUB_OUTPUT,
        `publish=${publish}\nchrome=${chrome}\nfirefox=${firefox}\n`
      )
    }
  }

  function build() {
    run("npm", ["ci"])
    inTemporaryDirectory((directory) => {
      const envFile = path.join(directory, ".env")
      fs.writeFileSync(envFile, settings.contents)
      const buildEnv = { RELEASE_ENV_FILE: envFile }
      run("npm", ["run", "verify"], buildEnv)
      for (const target of ["chrome", "firefox"]) {
        run("node", [
          "scripts/check-build.js",
          target,
          `dist/${target}`,
          "--require-env",
          settings.names.join(","),
        ])
      }
      run(
        "npx",
        ["--yes", WEB_EXT, "lint", "--source-dir", path.join(root, "dist/firefox")],
        {},
        directory
      )
      if (git("rev-parse", "HEAD") !== commit) throw new Error("HEAD changed during build")
      run("node", ["scripts/release/package.js"], buildEnv)
    })
    if (!stage) checkStores()
  }

  function githubRelease() {
    if (git("rev-parse", "HEAD") !== commit) throw new Error("HEAD changed before publishing")
    run("node", ["scripts/release/preflight.js", version])
    checkPublication(commit, version, githubEnv)
    run(
      "gh",
      [
        "release",
        "create",
        tag,
        "--target",
        commit,
        "--title",
        `Version ${tag}`,
        "--notes-file",
        path.join(packages, "release-notes.md"),
        zip("chrome"),
        zip("firefox"),
      ],
      githubEnv
    )
  }

  function submitChrome() {
    run(
      "node",
      [
        "scripts/release/chrome-web-store.js",
        "publish",
        "--zip",
        zip("chrome"),
        ...(rollout ? ["--rollout", rollout] : []),
      ],
      chromeEnv
    )
  }

  function submitFirefox() {
    inTemporaryDirectory((directory) => {
      const source = path.join(directory, "firefox")
      run("unzip", ["-q", zip("firefox"), "-d", source])
      run(
        "npx",
        [
          "--yes",
          WEB_EXT,
          "sign",
          "--channel",
          "listed",
          "--source-dir",
          source,
          "--upload-source-code",
          zip("source"),
          "--amo-metadata",
          path.join(packages, "amo-metadata.json"),
          "--approval-timeout",
          "0",
          "--artifacts-dir",
          "web-ext-artifacts",
          "--no-input",
        ],
        firefoxEnv,
        directory
      )
    })
  }

  const actions = {
    prepare: () => openReleasePR(root, version, githubEnv),
    preflight,
    build,
    github: githubRelease,
    chrome: submitChrome,
    firefox: submitFirefox,
  }
  for (const step of config.steps) actions[step]()
}

try {
  const config = releasePlan(process.argv.slice(2), process.env)
  if (config.prepare || config.publish || config.stage) {
    release(config, SOURCE)
  } else {
    inTemporaryDirectory((directory) => {
      const root = dryRunCheckout(SOURCE, directory)
      try {
        release(config, root)
        exportPreview(root, SOURCE)
      } finally {
        process.chdir(SOURCE)
      }
    })
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
