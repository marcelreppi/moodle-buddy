/**
 * Sanity checks for a production build directory.
 *
 * Usage: node scripts/check-build.js <chrome|firefox> [build-dir] [--require-env NAME[,NAME]]
 *
 * Catches the mistakes that would otherwise only show up after a store upload:
 * a broken or dev-mode bundle, a manifest that references missing files, a changed
 * add-on ID and silently changed permissions.
 */
const fs = require("fs")
const path = require("path")
const ts = require("typescript")
const pkg = require("../package.json")
const { renderUpdatePage, UPDATE_PAGE } = require("./release/update-page")

// Changing these has consequences for every existing user, so a change has to be made
// here as well, on purpose.
//
// - Permissions: new permissions trigger a store review, and Chrome disables the extension
//   for existing users until they accept the new permissions.
// - Firefox content security policy: without one Firefox sends the requests of the background
//   script to https://, which breaks downloads from a Moodle without HTTPS.
// - Firefox add-on ID: a different ID is a different add-on. Updates would no longer reach
//   existing users.
// - Firefox data collection: Firefox asks existing users to accept new required data before it
//   installs an update, and everything the extension sends has to be covered by this list.
const EXPECTED_PERMISSIONS = ["activeTab", "downloads", "scripting", "storage"]
const EXPECTED_HOST_PERMISSIONS = ["<all_urls>"]
const EXPECTED_FIREFOX_CONTENT_SECURITY_POLICY = "script-src 'self'"
const EXPECTED_FIREFOX_ID = "{29d2b673-83e5-4aca-a0b8-f9130b9b9cb7}"
const EXPECTED_FIREFOX_REQUIRED_DATA = ["none"]
const EXPECTED_FIREFOX_OPTIONAL_DATA = ["technicalAndInteraction"]

const args = process.argv.slice(2)
const requireEnvIndex = args.indexOf("--require-env")
const requiredEnv = requireEnvIndex === -1 ? [] : (args[requireEnvIndex + 1] ?? "").split(",")
if (requireEnvIndex !== -1) args.splice(requireEnvIndex, 2)
const [target, buildDirArg = "build"] = args

if (!["chrome", "firefox"].includes(target)) {
  console.error(
    "Usage: node scripts/check-build.js <chrome|firefox> [build-dir] [--require-env A,B]"
  )
  process.exit(2)
}

const buildDir = path.resolve(buildDirArg)
const errors = []
const check = (condition, message) => {
  if (!condition) errors.push(message)
}
const sameSet = (a, b) => JSON.stringify([...(a ?? [])].sort()) === JSON.stringify([...b].sort())
const exists = (file) => fs.existsSync(path.join(buildDir, file))

function listFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(dir, entry.name)
    return entry.isDirectory() ? listFiles(entryPath) : [entryPath]
  })
}

function readManifest() {
  const manifestPath = path.join(buildDir, "manifest.json")
  if (!fs.existsSync(manifestPath)) {
    console.error(`✖ ${manifestPath} does not exist. Run the build first.`)
    process.exit(1)
  }
  return JSON.parse(fs.readFileSync(manifestPath, "utf8"))
}

const manifest = readManifest()
const updateTemplate = fs.readFileSync(path.join(__dirname, "../src", UPDATE_PAGE), "utf8")
check(
  exists(UPDATE_PAGE) &&
    fs.readFileSync(path.join(buildDir, UPDATE_PAGE), "utf8") === renderUpdatePage(updateTemplate),
  `Update page does not match the release notes for v${pkg.version}`
)

// --- Manifest basics
check(
  manifest.manifest_version === 3,
  `manifest_version is ${manifest.manifest_version}, expected 3`
)
check(
  manifest.name === pkg.displayName,
  `name is "${manifest.name}", expected "${pkg.displayName}"`
)
check(
  manifest.version === pkg.version,
  `version is ${manifest.version}, expected ${pkg.version} from package.json`
)
check(
  /^\d+(\.\d+){1,3}$/.test(manifest.version ?? ""),
  `version "${manifest.version}" is not a valid extension version`
)

// --- Permissions
check(
  sameSet(manifest.permissions, EXPECTED_PERMISSIONS),
  `permissions changed: got ${JSON.stringify(manifest.permissions)}, expected ${JSON.stringify(EXPECTED_PERMISSIONS)}. ` +
    "New permissions trigger a store review and disable the extension for existing Chrome users until they re-approve. " +
    "If this is intended, update EXPECTED_PERMISSIONS in scripts/check-build.js and mention it in the release notes."
)
check(
  sameSet(manifest.host_permissions, EXPECTED_HOST_PERMISSIONS),
  `host_permissions changed: got ${JSON.stringify(manifest.host_permissions)}, expected ${JSON.stringify(EXPECTED_HOST_PERMISSIONS)}. ` +
    "If this is intended, update EXPECTED_HOST_PERMISSIONS in scripts/check-build.js and mention it in the release notes."
)

// --- Browser specific parts
const background = manifest.background ?? {}
if (target === "chrome") {
  check(typeof background.service_worker === "string", "background.service_worker is missing")
  check(background.scripts === undefined, "background.scripts must not be set in the Chrome build")
} else {
  check(Array.isArray(background.scripts), "background.scripts is missing")
  check(
    background.service_worker === undefined,
    "background.service_worker must not be set in the Firefox build"
  )
  const contentSecurityPolicy = manifest.content_security_policy?.extension_pages
  check(
    contentSecurityPolicy === EXPECTED_FIREFOX_CONTENT_SECURITY_POLICY,
    `Firefox content security policy is ${contentSecurityPolicy}, expected ${EXPECTED_FIREFOX_CONTENT_SECURITY_POLICY}`
  )
  const firefoxId = manifest.browser_specific_settings?.gecko?.id
  check(
    firefoxId === EXPECTED_FIREFOX_ID,
    `Firefox add-on ID is ${firefoxId}, expected ${EXPECTED_FIREFOX_ID}. A different ID is a different add-on on addons.mozilla.org.`
  )
  const dataCollection = manifest.browser_specific_settings?.gecko?.data_collection_permissions
  check(
    sameSet(dataCollection?.required, EXPECTED_FIREFOX_REQUIRED_DATA) &&
      sameSet(dataCollection?.optional, EXPECTED_FIREFOX_OPTIONAL_DATA),
    `Firefox data collection permissions changed: got ${JSON.stringify(dataCollection)}. ` +
      "If this is intended, update the expected data in scripts/check-build.js, the privacy texts and the release notes."
  )
}

// --- Every file the manifest references exists
const referencedFiles = [
  ...Object.values(manifest.icons ?? {}),
  ...Object.values(manifest.action?.default_icon ?? {}),
  manifest.action?.default_popup,
  manifest.options_ui?.page,
  background.service_worker,
  ...(background.scripts ?? []),
  ...(manifest.content_scripts ?? []).flatMap((cs) => [...(cs.js ?? []), ...(cs.css ?? [])]),
  ...(manifest.web_accessible_resources ?? []).flatMap((war) => war.resources ?? []),
].filter((file) => typeof file === "string" && !file.includes("*"))

for (const file of referencedFiles) {
  check(exists(file), `manifest.json references ${file}, which is not in the build`)
}

// --- Every content script that is injected at runtime exists
// These are not listed in the manifest. The background script injects
// `content-scripts/<ScriptName>.js`, so a missing file only fails on a real Moodle page.
const messageTypesPath = path.join(__dirname, "..", "src", "types", "messages.types.ts")
const messageTypes = ts.createSourceFile(
  messageTypesPath,
  fs.readFileSync(messageTypesPath, "utf8"),
  ts.ScriptTarget.Latest
)
const scriptNameType = messageTypes.statements.find(
  (statement) => ts.isTypeAliasDeclaration(statement) && statement.name.text === "ScriptName"
)?.type
if (!scriptNameType || !ts.isUnionTypeNode(scriptNameType)) {
  throw new Error("Expected a ScriptName union in " + messageTypesPath)
}
const scriptNames = scriptNameType.types.map((member) => {
  if (!ts.isLiteralTypeNode(member) || !ts.isStringLiteral(member.literal)) {
    throw new Error("Expected a string literal in ScriptName")
  }
  return member.literal.text
})
for (const scriptName of scriptNames) {
  const file = `content-scripts/${scriptName}.js`
  check(exists(file), `${file} is injected at runtime but is not in the build`)
}

// --- Every local script or stylesheet an HTML page references exists
const allFiles = listFiles(buildDir)
for (const htmlFile of allFiles.filter((file) => file.endsWith(".html"))) {
  const html = fs.readFileSync(htmlFile, "utf8")
  for (const [, , reference] of html.matchAll(/<(?:script|link)\b[^>]*?\b(src|href)="([^"]+)"/g)) {
    if (/^([a-z]+:)?\/\//i.test(reference) || reference.startsWith("data:")) continue
    const referenced = reference.startsWith("/")
      ? path.join(buildDir, reference)
      : path.resolve(path.dirname(htmlFile), reference)
    check(
      fs.existsSync(referenced.split(/[?#]/)[0]),
      `${path.relative(buildDir, htmlFile)} references ${reference}, which is not in the build`
    )
  }
}

// --- Bundles are production bundles
const jsFiles = allFiles.filter((file) => file.endsWith(".js"))
check(jsFiles.length > 0, "the build contains no JavaScript files")
for (const jsFile of jsFiles) {
  const relative = path.relative(buildDir, jsFile)
  const content = fs.readFileSync(jsFile, "utf8")
  check(content.trim().length > 0, `${relative} is empty`)
  check(
    !/^\/\/# sourceMappingURL=data:/m.test(content),
    `${relative} contains an inline source map. This looks like a development build.`
  )
  // Values from the .env file are inlined at build time. dotenv-webpack replaces missing
  // ones with this marker, which silently turns the feature off.
  for (const name of requiredEnv.filter(Boolean)) {
    check(
      !content.includes(`"MISSING_ENV_VAR".${name}`),
      `${relative} was built without ${name}. Set it in extension/.env before building.`
    )
  }
}

if (errors.length > 0) {
  console.error(`✖ ${target} build in ${buildDir} failed ${errors.length} check(s):`)
  for (const error of errors) console.error(`  - ${error}`)
  process.exit(1)
}

console.log(
  `✔ ${target} build OK: v${manifest.version}, ${allFiles.length} files, ${referencedFiles.length} manifest references checked`
)
