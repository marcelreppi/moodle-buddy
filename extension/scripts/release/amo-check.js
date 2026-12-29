/**
 * Checks the addons.mozilla.org API credentials and their access to the add-on
 * without changing anything.
 * https://mozilla.github.io/addons-server/topics/api/auth.html
 *
 * Usage: node scripts/release/amo-check.js
 *
 * Environment: WEB_EXT_API_KEY (JWT issuer) and WEB_EXT_API_SECRET (JWT secret),
 * the same variables `web-ext sign` reads.
 *
 * The upload itself is done by `web-ext sign` in the release workflow. This check runs
 * before the release is created, so that wrong credentials do not leave a release half done.
 * The script has no dependencies and never prints credentials or tokens.
 */
const crypto = require("crypto")
const fs = require("fs")
const path = require("path")

const BASE_URL = process.env.AMO_BASE_URL || "https://addons.mozilla.org/api/v5/"
// The Firefox add-on ID from src/manifest.js
const ADDON_ID = "{29d2b673-83e5-4aca-a0b8-f9130b9b9cb7}"

function fail(message) {
  console.error(`✖ ${message}`)
  process.exit(1)
}

const base64url = (input) => Buffer.from(input).toString("base64url")

function createJwt(issuer, secret) {
  const now = Math.floor(Date.now() / 1000)
  const unsigned = [
    base64url(JSON.stringify({ alg: "HS256", typ: "JWT" })),
    base64url(JSON.stringify({ iss: issuer, jti: crypto.randomUUID(), iat: now, exp: now + 60 })),
  ].join(".")
  const signature = crypto.createHmac("sha256", secret).update(unsigned).digest("base64url")
  return `${unsigned}.${signature}`
}

async function main() {
  const issuer = process.env.WEB_EXT_API_KEY
  const secret = process.env.WEB_EXT_API_SECRET
  if (!issuer || !secret) {
    fail(
      "WEB_EXT_API_KEY and WEB_EXT_API_SECRET have to be set. " +
        "npm run release reads them from AMO_JWT_ISSUER and AMO_JWT_SECRET."
    )
  }

  const profile = await fetch(new URL("accounts/profile/", BASE_URL), {
    headers: { Authorization: `JWT ${createJwt(issuer, secret)}` },
  })
  if (!profile.ok) {
    fail(
      `addons.mozilla.org rejected the credentials with HTTP ${profile.status}: ${(await profile.text()).slice(0, 500)}`
    )
  }

  // Only authors of the add-on may list its unlisted versions
  const authorOnlyVersions = await fetch(
    new URL(
      `addons/addon/${encodeURIComponent(ADDON_ID)}/versions/?filter=all_with_unlisted&page_size=1`,
      BASE_URL
    ),
    { headers: { Authorization: `JWT ${createJwt(issuer, secret)}` } }
  )
  if (!authorOnlyVersions.ok) {
    fail(
      `The credentials are valid, but reading the add-on as its author failed with HTTP ${authorOnlyVersions.status}: ${(await authorOnlyVersions.text()).slice(0, 500)}`
    )
  }
  const lines = ["Credentials are valid and have access to the add-on, nothing was changed"]

  // Informational only: the version that is currently listed
  try {
    const addon = await fetch(new URL(`addons/addon/${encodeURIComponent(ADDON_ID)}/`, BASE_URL))
    const listedVersion = addon.ok ? (await addon.json()).current_version?.version : undefined
    const { version } = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, "..", "..", "package.json"), "utf8")
    )
    if (listedVersion) lines.push(`Listed version: ${listedVersion}, package.json: ${version}`)
  } catch (error) {
    console.warn(`⚠ Could not read the listed version: ${error.message}`)
  }

  for (const line of lines) console.log(line)
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      ["", "### addons.mozilla.org", "", ...lines.map((line) => `- ${line}`), ""].join("\n")
    )
  }
}

main().catch((error) => fail(error.message))
