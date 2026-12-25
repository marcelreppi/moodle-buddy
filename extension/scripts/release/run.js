const { execFileSync } = require("node:child_process")
const fs = require("node:fs")
const os = require("node:os")
const path = require("node:path")
const { releaseEnvironment } = require("./environment")
const { releasePlan, publicEnv } = require("./plan")

const ROOT = path.resolve(__dirname, "../..")
const PACKAGES = path.join(ROOT, "dist/release")
const WEB_EXT = "web-ext@10.8.0"
const CHROME_ID = "nomahjpllnbcpbggnpiehiecfbjmcaeo"
const MAIN = "refs/heads/main"

function run(command, args, env = {}, cwd = ROOT) {
  execFileSync(command, args, { cwd, env: { ...process.env, ...env }, stdio: "inherit" })
}

function git(...args) {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).trim()
}

function inTemporaryDirectory(action) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "moodle-buddy-"))
  try {
    action(directory)
  } finally {
    fs.rmSync(directory, { recursive: true, force: true })
  }
}

function release(config) {
  const { version, publish, chrome, firefox, rollout, stage } = config
  const tag = `v${version}`
  const zip = (target) => path.join(PACKAGES, `moodle-buddy-${target}-${tag}.zip`)
  const commit = git("rev-parse", "HEAD")
  const { apiUrl, credentials: env } = releaseEnvironment(ROOT, process.env)
  const githubEnv = env.GH_TOKEN ? { GH_TOKEN: env.GH_TOKEN } : {}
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

  function preflight() {
    if (git("status", "--porcelain")) throw new Error("Release requires a clean working tree")
    if (publish) {
      const ref = stage ? process.env.GITHUB_REF : git("symbolic-ref", "HEAD")
      if (ref !== MAIN) throw new Error("Publish from main only")
      if (!apiUrl) throw new Error("Set API_URL in .env or EXTENSION_API_URL in Actions")
      if (!stage) {
        const [remoteCommit] = git("ls-remote", "--exit-code", "origin", MAIN).split("\t")
        if (remoteCommit !== commit) throw new Error("HEAD must match origin/main")
        run("gh", ["auth", "status", "--active"], githubEnv)
      }
    }
    if (!apiUrl) console.warn("Dry run without API_URL")
    run("node", ["scripts/release/preflight.js", version, ...(publish ? [] : ["--dry-run"])])
    if (chrome) run("node", ["scripts/release/chrome-web-store.js", "check"], chromeEnv)
    if (firefox) run("node", ["scripts/release/amo-check.js"], firefoxEnv)
  }

  function build() {
    if (publish && !apiUrl) throw new Error("Missing production API_URL")
    run("npm", ["ci"])
    inTemporaryDirectory((directory) => {
      const envFile = path.join(directory, ".env")
      fs.writeFileSync(envFile, publicEnv(apiUrl))
      const buildEnv = { RELEASE_ENV_FILE: envFile }
      run("npm", ["run", "verify"], buildEnv)
      if (apiUrl) {
        for (const target of ["chrome", "firefox"]) {
          run("node", [
            "scripts/check-build.js",
            target,
            `dist/${target}`,
            "--require-env",
            "API_URL",
          ])
        }
      }
      run(
        "npx",
        ["--yes", WEB_EXT, "lint", "--source-dir", path.join(ROOT, "dist/firefox")],
        {},
        directory
      )
      if (git("rev-parse", "HEAD") !== commit) throw new Error("HEAD changed during build")
      run("node", ["scripts/release/package.js"], buildEnv)
    })
  }

  function githubRelease() {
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
        path.join(PACKAGES, "release-notes.md"),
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
          path.join(PACKAGES, "amo-metadata.json"),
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
    preflight,
    build,
    github: githubRelease,
    chrome: submitChrome,
    firefox: submitFirefox,
  }
  for (const step of config.steps) actions[step]()
}

try {
  process.chdir(ROOT)
  release(releasePlan(process.argv.slice(2), process.env))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
