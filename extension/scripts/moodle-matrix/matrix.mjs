#!/usr/bin/env node
// Moodle version matrix: installs a real Moodle of a given version in Docker, seeds the
// content from seed/content.json, captures pages as a logged-in student and removes the site
// again. See docs/moodle-compatibility.md.

import { execFile, spawn } from "node:child_process"
import { existsSync } from "node:fs"
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"

import { captureEnrolledCourses, capturePages } from "./lib/capture.mjs"

const execFileAsync = promisify(execFile)

const here = path.dirname(fileURLToPath(import.meta.url))
const extensionDir = path.resolve(here, "../..")
const fixturesDir = path.join(extensionDir, "test/moodle-matrix/fixtures")
const cacheDir = process.env.MOODLE_MATRIX_CACHE ?? path.join(here, ".cache")
const moodleRepo = "https://github.com/moodle/moodle.git"

const THEMES = ["boost", "classic"]
const ADMIN_PASSWORD = "Matrix-Admin-1!"

const { versions } = JSON.parse(await readFile(path.join(here, "versions.json"), "utf8"))
const content = JSON.parse(await readFile(path.join(here, "seed/content.json"), "utf8"))

/** Runs a command, streams nothing, and returns its stdout. Throws with the output on failure. */
function run(command, args, { env, cwd, input } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      env: { ...process.env, ...env },
      stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
    })
    let stdout = ""
    let output = ""
    child.stdout.on("data", (chunk) => {
      stdout += chunk
      output += chunk
    })
    child.stderr.on("data", (chunk) => {
      output += chunk
    })
    child.on("error", reject)
    child.on("close", (code) => {
      if (code === 0) {
        resolve(stdout)
      } else {
        const tail = output.split("\n").slice(-40).join("\n")
        reject(new Error(`${command} ${args.join(" ")} exited with ${code}\n${tail}`))
      }
    })
    if (input !== undefined) child.stdin.end(input)
  })
}

async function timed(label, timings, action) {
  const start = Date.now()
  console.log(`- ${label}`)
  const result = await action()
  timings[label] = Math.round((Date.now() - start) / 1000)
  return result
}

function findVersion(id) {
  const version = versions.find((v) => v.id === id || v.branch === id)
  if (version) return version

  // A stable branch that is newer than this list: run it like the development branch.
  const stable = id.match(/^MOODLE_(\d)(\d{2})_STABLE$/)
  const development = versions.find((v) => v.development)
  if (stable && development) {
    return {
      id: `${stable[1]}.${Number(stable[2])}`,
      branch: id,
      php: development.php,
      db: development.db,
    }
  }
  throw new Error(`Unknown version "${id}". Known: ${versions.map((v) => v.id).join(", ")}`)
}

/** Shallow checkout of the branch in the cache, brought up to date unless told otherwise. */
async function ensureSource(version, { update }) {
  const dir = path.join(cacheDir, "src", version.branch)
  if (!existsSync(path.join(dir, ".git"))) {
    await mkdir(path.dirname(dir), { recursive: true })
    await run("git", [
      "clone",
      "--quiet",
      "--depth",
      "1",
      "--branch",
      version.branch,
      moodleRepo,
      dir,
    ])
  } else if (update) {
    await run("git", ["fetch", "--quiet", "--depth", "1", "origin", version.branch], { cwd: dir })
    await run("git", ["reset", "--quiet", "--hard", "FETCH_HEAD"], { cwd: dir })
  }
  const commit = (await run("git", ["rev-parse", "HEAD"], { cwd: dir })).trim()
  return { dir, commit }
}

function composeFor(version, sourceDir, port, wwwroot = "") {
  const project = `mbmatrix-${version.id.replace(/[^a-z0-9]/gi, "")}-${port}`
  const env = {
    MATRIX_DB_IMAGE: version.db,
    MATRIX_PHP: version.php,
    MATRIX_PORT: String(port),
    MATRIX_SRC: sourceDir,
    MATRIX_WWWROOT: wwwroot,
  }
  const compose = (...args) =>
    run(
      "docker",
      ["compose", "-p", project, "-f", path.join(here, "docker-compose.yml"), ...args],
      { env }
    )
  const php = (...args) => compose("exec", "-T", "-u", "www-data", "web", "php", ...args)
  return { compose, php }
}

/**
 * Installs a fresh Moodle of one version and seeds it. Every call starts from nothing: the
 * database and the uploaded files of the site only exist in memory.
 *
 * @param wwwroot address the site answers under, if not the one of the captured pages
 * @returns the manifest of the seeder and `remove()`, which the caller has to call in the end
 */
async function installSite(version, { port, update, keep, wwwroot }, timings) {
  const source = await timed("checkout", timings, () => ensureSource(version, { update }))
  await copyFile(path.join(here, "seed/config.php"), path.join(source.dir, "config.php"))

  const { compose, php } = composeFor(version, source.dir, port, wwwroot)
  const remove = async () => {
    if (keep) {
      console.log(`Site left running on http://127.0.0.1:${port} (send "Host: moodle.example.edu")`)
    } else {
      await compose("down", "--volumes", "--remove-orphans")
    }
  }
  // Leftovers of an aborted run would make the install fail.
  await compose("down", "--volumes", "--remove-orphans")

  try {
    await timed("start containers", timings, () => compose("up", "--detach", "--wait"))

    await timed("install", timings, () =>
      php(
        "/var/www/html/admin/cli/install_database.php",
        "--agree-license",
        "--lang=en",
        "--adminuser=admin",
        `--adminpass=${ADMIN_PASSWORD}`,
        "--adminemail=admin@example.com",
        "--fullname=Moodle Buddy Matrix",
        "--shortname=MBM"
      )
    )

    const manifest = await timed("seed", timings, async () => {
      const output = await php("/opt/moodle-matrix/seed.php")
      const json = output.match(/MATRIX_MANIFEST_BEGIN\n([\s\S]*)\nMATRIX_MANIFEST_END/)
      if (!json) throw new Error(`Seeder printed no manifest:\n${output.slice(-2000)}`)
      return JSON.parse(json[1])
    })

    return { source, php, manifest, remove }
  } catch (error) {
    await remove()
    throw error
  }
}

/**
 * Installs, seeds and captures one version into `outDir`, then removes the site.
 */
async function captureVersion(version, { outDir, port, update, keep }) {
  const timings = {}
  const started = Date.now()
  console.log(`\n== Moodle ${version.id} (${version.branch}, PHP ${version.php}, ${version.db}) ==`)

  const site = await installSite(version, { port, update, keep }, timings)
  const { source, php, manifest } = site

  try {
    await rm(outDir, { recursive: true, force: true })
    await mkdir(outDir, { recursive: true })

    // Classic was removed from core in Moodle 5.3. Asking for a missing theme would silently
    // capture the default theme a second time.
    const themes = THEMES.filter((theme) =>
      ["theme", "public/theme"].some((dir) => existsSync(path.join(source.dir, dir, theme)))
    )

    const pages = {}
    for (const theme of themes) {
      await timed(`capture ${theme}`, timings, async () => {
        await php("/var/www/html/admin/cli/cfg.php", "--name=theme", `--set=${theme}`)
        const result = await capturePages({
          port,
          outDir: path.join(outDir, theme),
          manifest,
          credentials: content.users.student,
        })
        pages[theme] = result.captured
        if (theme === themes[0]) {
          await captureEnrolledCourses({
            session: result.session,
            context: result.context,
            outFile: path.join(outDir, "enrolled-courses.json"),
          })
        }
      })
    }

    // The release and commit change with every weekly Moodle build even when no page does,
    // so they are kept apart from the manifest that the comparison looks at.
    const { moodle, ...seeded } = manifest
    await writeJson(path.join(outDir, "manifest.json"), {
      version: version.id,
      branch: version.branch,
      ...seeded,
      pages,
    })
    await writeJson(path.join(outDir, "source.json"), { ...moodle, commit: source.commit })

    timings.total = Math.round((Date.now() - started) / 1000)
    console.log(`Moodle ${version.id}: ${moodle.release}, done in ${timings.total}s`)
    console.log(`Captured as: ${version.id}`)
    return { timings, release: moodle.release }
  } finally {
    await site.remove()
  }
}

/** Address of the site in the browser tests. The browser is told which port it is behind. */
const BROWSER_ORIGIN = "http://moodle.example.edu"

/**
 * Installs and seeds one version and runs the browser tests of e2e/real-moodle against it:
 * the built extension in Chromium, logged in as the seeded student.
 */
async function runBrowserTests(version, { port, update, keep }, playwrightArgs) {
  const timings = {}
  console.log(`\n== Moodle ${version.id} (${version.branch}, PHP ${version.php}, ${version.db}) ==`)

  const site = await installSite(version, { port, update, keep, wwwroot: BROWSER_ORIGIN }, timings)
  const siteFile = path.join(cacheDir, `site-${port}.json`)
  try {
    await mkdir(cacheDir, { recursive: true })
    await writeJson(siteFile, {
      version: version.id,
      origin: BROWSER_ORIGIN,
      port,
      users: content.users,
      manifest: { version: version.id, branch: version.branch, ...site.manifest, pages: {} },
    })
    console.log(`- browser tests (site description: ${siteFile})`)
    return await new Promise((resolve, reject) => {
      const child = spawn(
        "npx",
        [
          "playwright",
          "test",
          "--config",
          "e2e/real-moodle/playwright.config.ts",
          ...playwrightArgs,
        ],
        { cwd: extensionDir, env: { ...process.env, MB_REAL_MOODLE: siteFile }, stdio: "inherit" }
      )
      child.on("error", reject)
      child.on("close", (code) => resolve(code === 0))
    })
  } finally {
    if (!keep) await rm(siteFile, { force: true })
    await site.remove()
  }
}

async function writeJson(file, value) {
  await writeFile(file, `${JSON.stringify(value, null, 2)}\n`)
}

/** Compares two fixture directories, ignoring source.json. Returns a diff summary or "". */
async function diffFixtures(committed, fresh) {
  const diff = async (...format) => {
    try {
      await execFileAsync(
        "git",
        ["diff", "--no-index", ...format, "--", committed, fresh, ":(exclude)*source.json"],
        { maxBuffer: 256 * 1024 * 1024 }
      )
      return ""
    } catch (error) {
      if (error.code === 1) return error.stdout
      throw error
    }
  }
  const stat = await diff("--stat=200")
  if (!stat) return ""
  const changedLines = (await diff("--unified=0"))
    .split("\n")
    .filter((line) => /^[-+](?![-+]{2} )/.test(line))
    .slice(0, 40)
    .map((line) => (line.length > 300 ? `${line.slice(0, 300)}...` : line))
  return `${stat}\nFirst changed lines:\n${changedLines.join("\n")}\n`
}

/** The newest MOODLE_XYZ_STABLE branch that exists upstream. */
async function latestStableBranch() {
  const output = await run("git", ["ls-remote", "--heads", moodleRepo, "MOODLE_*_STABLE"])
  const branches = output
    .split("\n")
    .map((line) => line.match(/refs\/heads\/(MOODLE_(\d+)_STABLE)$/))
    .filter(Boolean)
    .map(([, branch, number]) => ({
      branch,
      number: Number(number.length === 2 ? `${number[0]}0${number[1]}` : number),
    }))
    .sort((a, b) => b.number - a.number)
  return branches[0].branch
}

const docsFile = path.resolve(extensionDir, "../docs/moodle-compatibility.md")

const PAGE_GROUPS = [
  { title: "Dashboard", match: /^(dashboard|my-courses)$/ },
  { title: "Course page", match: /^course-/ },
  { title: "Section page", match: /^section-/ },
  { title: "Activity page", match: /^activity-(assign|page)$/ },
  { title: "Folder page", match: /^activity-folder$/ },
  { title: "Resources overview", match: /^resources-index$/ },
]

/**
 * Runs the fixture suite and rewrites the generated part of docs/moodle-compatibility.md
 * from its results.
 */
async function writeDocs() {
  const tmp = await mkdtemp(path.join(os.tmpdir(), "moodle-matrix-"))
  const reportFile = path.join(tmp, "results.json")
  try {
    await run("npx", ["vitest", "run", "test/moodle-matrix"], {
      cwd: extensionDir,
      env: { MOODLE_MATRIX_REPORT: reportFile },
    })
    const results = JSON.parse(await readFile(reportFile, "utf8"))

    const lines = [
      "| Moodle | Captured build | Theme | " + PAGE_GROUPS.map((g) => g.title).join(" | ") + " |",
      "| --- | --- | --- | " + PAGE_GROUPS.map(() => "---").join(" | ") + " |",
    ]
    const ids = [...new Set(results.map((r) => r.version))]
    for (const id of ids) {
      const version = versions.find((v) => v.id === id)
      const source = JSON.parse(await readFile(path.join(fixturesDir, id, "source.json"), "utf8"))
      const label = `${id}${version?.lts ? " LTS" : ""}${version?.development ? " (development)" : ""}`
      for (const theme of THEMES.filter((t) =>
        results.some((r) => r.version === id && r.theme === t)
      )) {
        const cells = PAGE_GROUPS.map((group) => {
          const rows = results.filter(
            (r) => r.version === id && r.theme === theme && group.match.test(r.page)
          )
          if (rows.length === 0) return "not in this version"
          const issues = [...new Set(rows.filter((r) => r.issue).map((r) => r.issue))]
          return issues.length === 0
            ? "pass"
            : `known issues: ${issues.map((i) => `\`${i}\``).join(", ")}`
        })
        lines.push(`| ${label} | ${source.release} | ${theme} | ${cells.join(" | ")} |`)
      }
    }

    const issueIds = [...new Set(results.filter((r) => r.issue).map((r) => r.issue))]
    const issueLines = issueIds.map((issue) => {
      const rows = results.filter((r) => r.issue === issue)
      const affected = [...new Set(rows.map((r) => r.version))].join(", ")
      const themes = [...new Set(rows.map((r) => r.theme))].join(", ")
      return `- \`${issue}\`: ${rows[0].summary}. Versions: ${affected}. Themes: ${themes}.`
    })

    const total = results.length
    const expected = results.filter((r) => r.status !== "pass").length
    const generated = [
      "<!-- matrix:start (generated by `npm run moodle-matrix docs`, do not edit) -->",
      "",
      ...lines,
      "",
      `${total} assertions over ${ids.length} Moodle versions: ${total - expected} pass, ${expected} are expected failures.`,
      "",
      "Known issues (details, markup and likely fix in `extension/test/moodle-matrix/knownIssues.ts`):",
      "",
      ...(issueLines.length ? issueLines : ["- none"]),
      "",
      "<!-- matrix:end -->",
    ].join("\n")

    const doc = await readFile(docsFile, "utf8")
    const updated = doc.replace(/<!-- matrix:start[\s\S]*<!-- matrix:end -->/, generated)
    if (updated === doc && !doc.includes(generated)) {
      throw new Error(`${docsFile} has no matrix:start / matrix:end markers`)
    }
    await writeFile(docsFile, updated)
    await run("npx", ["prettier", "--write", docsFile], { cwd: extensionDir })
    console.log(`Updated ${path.relative(process.cwd(), docsFile)}`)
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
}

function parseArgs(argv) {
  const options = { port: 18080, update: true, keep: false, out: undefined, playwrightArgs: [] }
  const positional = []
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === "--") {
      // Everything after a lone "--" goes to the browser test runner
      options.playwrightArgs = argv.slice(i + 1)
      break
    }
    if (arg === "--port") options.port = Number(argv[++i])
    else if (arg === "--out") options.out = path.resolve(argv[++i])
    else if (arg === "--no-update") options.update = false
    else if (arg === "--keep") options.keep = true
    else if (arg.startsWith("--")) throw new Error(`Unknown option ${arg}`)
    else positional.push(arg)
  }
  return { options, positional }
}

const usage = `Usage: node scripts/moodle-matrix/matrix.mjs <command> [versions...] [options]

Commands
  list                 Show the versions of the matrix
  capture <version>..  Install, seed and capture versions into the committed fixtures
                       ("all" for every version)
  check <version>..    Capture again into a temporary directory and compare with the
                       committed fixtures
  e2e <version>..      Install and seed versions and run the browser tests of
                       e2e/real-moodle against each: the built extension in Chromium,
                       logged in as a student (needs "npm run build:test" first).
                       Arguments after "--" go to Playwright.
  latest-stable        Print the newest stable branch that exists upstream and whether
                       the matrix knows it
  docs                 Run the fixture suite and regenerate the table in
                       docs/moodle-compatibility.md from its results

Options
  --port <n>           Host port for the site (default 18080)
  --out <dir>          capture: write below this directory instead of the fixtures
  --no-update          Use the cached Moodle checkout as it is
  --keep               Leave the site running afterwards, for debugging
`

async function main() {
  const [command, ...rest] = process.argv.slice(2)
  const { options, positional } = parseArgs(rest)
  const selected = () => {
    if (positional.length === 0) throw new Error('Name at least one version, or "all"')
    return positional.includes("all") ? versions : positional.map(findVersion)
  }

  switch (command) {
    case "list":
      for (const v of versions) {
        const notes = [v.lts ? "LTS" : "", v.development ? "development" : ""]
          .filter(Boolean)
          .join(", ")
        console.log(`${v.id.padEnd(5)} ${v.branch.padEnd(18)} PHP ${v.php}  ${v.db}  ${notes}`)
      }
      break

    case "capture": {
      const summary = []
      for (const version of selected()) {
        const outDir = path.join(options.out ?? fixturesDir, version.id)
        try {
          const { timings, release } = await captureVersion(version, { ...options, outDir })
          summary.push({ version: version.id, release, ...timings })
        } catch (error) {
          // One version that does not install must not stop the others.
          console.error(`Moodle ${version.id} failed: ${error.message}`)
          summary.push({ version: version.id, release: "FAILED" })
          process.exitCode = 1
        }
      }
      console.table(summary)
      break
    }

    case "check": {
      let failed = false
      for (const version of selected()) {
        const tmp = await mkdtemp(path.join(os.tmpdir(), "moodle-matrix-"))
        try {
          await captureVersion(version, { ...options, outDir: path.join(tmp, version.id) })
          const diff = await diffFixtures(
            path.join(fixturesDir, version.id),
            path.join(tmp, version.id)
          )
          if (diff) {
            failed = true
            console.log(
              `Moodle ${version.id}: capture differs from the committed fixtures\n${diff}`
            )
          } else {
            console.log(`Moodle ${version.id}: capture is identical to the committed fixtures`)
          }
        } finally {
          await rm(tmp, { recursive: true, force: true })
        }
      }
      if (failed) process.exitCode = 1
      break
    }

    case "e2e": {
      const summary = []
      for (const version of selected()) {
        try {
          const passed = await runBrowserTests(version, options, options.playwrightArgs)
          summary.push({ version: version.id, result: passed ? "passed" : "FAILED" })
          if (!passed) process.exitCode = 1
        } catch (error) {
          console.error(`Moodle ${version.id} failed: ${error.message}`)
          summary.push({ version: version.id, result: "NOT RUN" })
          process.exitCode = 1
        }
      }
      console.table(summary)
      break
    }

    case "latest-stable": {
      const branch = await latestStableBranch()
      const known = versions.find((v) => v.branch === branch)
      console.log(JSON.stringify({ branch, id: known?.id ?? null, known: Boolean(known) }))
      break
    }

    case "docs":
      await writeDocs()
      break

    default:
      console.log(usage)
      if (command !== undefined && command !== "help" && command !== "--help") process.exitCode = 1
  }
}

main().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
