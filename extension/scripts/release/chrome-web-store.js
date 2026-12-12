/**
 * Chrome Web Store upload, using the Chrome Web Store API v2.
 * https://developer.chrome.com/docs/webstore/using-api
 *
 * Usage:
 *   node scripts/release/chrome-web-store.js check
 *   node scripts/release/chrome-web-store.js publish --zip <file> [--rollout <1-100>]
 *
 * check    Authenticates and reads the item status. Changes nothing.
 * publish  Uploads the package and submits it for review. It is published once it is approved.
 *          --rollout publishes to a percentage of users. The store only allows this for
 *          items with more than 10,000 seven-day active users.
 *
 * Environment:
 *   CWS_PUBLISHER_ID, CWS_EXTENSION_ID
 *   and either CWS_SERVICE_ACCOUNT_KEY (JSON key of a service account)
 *   or CWS_CLIENT_ID, CWS_CLIENT_SECRET and CWS_REFRESH_TOKEN (OAuth)
 *
 * The script has no dependencies and never prints credentials or tokens.
 */
const crypto = require("crypto")
const fs = require("fs")

const API_BASE = process.env.CWS_API_BASE || "https://chromewebstore.googleapis.com"
const DEFAULT_TOKEN_URL = "https://oauth2.googleapis.com/token"
const SCOPE = "https://www.googleapis.com/auth/chromewebstore"
const UPLOAD_POLL_INTERVAL_MS = Number(process.env.CWS_POLL_INTERVAL_MS || 5000)
const UPLOAD_TIMEOUT_MS = 5 * 60 * 1000

function fail(message) {
  console.error(`✖ ${message}`)
  process.exit(1)
}

function requireEnv(name) {
  const value = process.env[name]
  if (!value) fail(`${name} is not set`)
  return value
}

const base64url = (input) => Buffer.from(input).toString("base64url")

async function requestJson(url, options, description) {
  const response = await fetch(url, options)
  const text = await response.text()
  if (!response.ok) {
    throw new Error(`${description} failed with HTTP ${response.status}: ${text.slice(0, 2000)}`)
  }
  return text === "" ? {} : JSON.parse(text)
}

async function requestToken(tokenUrl, params) {
  const { access_token: accessToken } = await requestJson(
    tokenUrl,
    { method: "POST", body: new URLSearchParams(params) },
    "Requesting an access token"
  )
  if (!accessToken) throw new Error("The token response did not contain an access token")
  return accessToken
}

function getAccessToken() {
  if (process.env.CWS_SERVICE_ACCOUNT_KEY) {
    let key
    try {
      key = JSON.parse(process.env.CWS_SERVICE_ACCOUNT_KEY)
    } catch {
      fail(
        "CWS_SERVICE_ACCOUNT_KEY is not valid JSON. Paste the complete key file into the secret."
      )
    }
    const tokenUrl = process.env.CWS_TOKEN_URL || key.token_uri || DEFAULT_TOKEN_URL
    const now = Math.floor(Date.now() / 1000)
    const unsigned = [
      base64url(JSON.stringify({ alg: "RS256", typ: "JWT" })),
      base64url(
        JSON.stringify({
          iss: key.client_email,
          scope: SCOPE,
          aud: key.token_uri || DEFAULT_TOKEN_URL,
          iat: now,
          exp: now + 600,
        })
      ),
    ].join(".")
    const signature = crypto.sign("RSA-SHA256", Buffer.from(unsigned), key.private_key)
    console.log("Authenticating with the service account")
    return requestToken(tokenUrl, {
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${signature.toString("base64url")}`,
    })
  }

  console.log("Authenticating with the OAuth refresh token")
  return requestToken(process.env.CWS_TOKEN_URL || DEFAULT_TOKEN_URL, {
    grant_type: "refresh_token",
    client_id: requireEnv("CWS_CLIENT_ID"),
    client_secret: requireEnv("CWS_CLIENT_SECRET"),
    refresh_token: requireEnv("CWS_REFRESH_TOKEN"),
  })
}

function describeRevision(revision) {
  if (!revision) return "none"
  const channels = (revision.distributionChannels ?? [])
    .map((channel) => `${channel.crxVersion} at ${channel.deployPercentage}%`)
    .join(", ")
  return `${revision.state}${channels ? ` (${channels})` : ""}`
}

function summarize(lines) {
  for (const line of lines) console.log(line)
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      ["", "### Chrome Web Store", "", ...lines.map((line) => `- ${line}`), ""].join("\n")
    )
  }
}

async function main() {
  const [command, ...rest] = process.argv.slice(2)
  const option = (name) => (rest.includes(name) ? rest[rest.indexOf(name) + 1] : undefined)

  if (!["check", "publish"].includes(command)) {
    fail("Usage: chrome-web-store.js <check|publish> [--zip <file>] [--rollout <1-100>]")
  }

  const zip = option("--zip")
  const rollout = option("--rollout")
  if (command === "publish") {
    if (!zip || !fs.existsSync(zip)) fail(`--zip ${zip ?? ""} does not exist`)
    if (rollout !== undefined && !/^([1-9]\d?|100)$/.test(rollout)) {
      fail(`--rollout has to be a whole number from 1 to 100, got "${rollout}"`)
    }
  }

  const item = `publishers/${requireEnv("CWS_PUBLISHER_ID")}/items/${requireEnv("CWS_EXTENSION_ID")}`
  const headers = { Authorization: `Bearer ${await getAccessToken()}` }
  const fetchStatus = () =>
    requestJson(`${API_BASE}/v2/${item}:fetchStatus`, { headers }, "Reading the item status")

  const status = await fetchStatus()
  const statusLines = [
    `Published: ${describeRevision(status.publishedItemRevisionStatus)}`,
    `Submitted: ${describeRevision(status.submittedItemRevisionStatus)}`,
  ]
  if (status.takenDown) statusLines.push("⚠ The item is taken down")
  if (status.warned) statusLines.push("⚠ The item has a policy warning")

  if (command === "check") {
    summarize(["Credentials are valid, nothing was changed", ...statusLines])
    return
  }
  for (const line of statusLines) console.log(line)

  // --- Upload
  console.log(`Uploading ${zip}`)
  const upload = await requestJson(
    `${API_BASE}/upload/v2/${item}:upload`,
    { method: "POST", headers, body: fs.readFileSync(zip) },
    "Uploading the package"
  )
  let uploadState = upload.uploadState
  const deadline = Date.now() + UPLOAD_TIMEOUT_MS
  while (uploadState === "IN_PROGRESS" || uploadState === "UPLOAD_IN_PROGRESS") {
    if (Date.now() > deadline)
      throw new Error("The store did not finish processing the upload in time")
    console.log("The store is processing the upload...")
    await new Promise((resolve) => setTimeout(resolve, UPLOAD_POLL_INTERVAL_MS))
    uploadState = (await fetchStatus()).lastAsyncUploadState
  }
  if (uploadState !== "SUCCEEDED") {
    throw new Error(`The upload ended in state ${uploadState}: ${JSON.stringify(upload)}`)
  }
  console.log(`Upload succeeded${upload.crxVersion ? ` (version ${upload.crxVersion})` : ""}`)

  // --- Submit for review. The item is published automatically once it is approved.
  const publishOptions =
    rollout === undefined
      ? { method: "POST", headers }
      : {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({
            publishType: "DEFAULT_PUBLISH",
            deployInfos: [{ deployPercentage: Number(rollout) }],
          }),
        }
  let published
  try {
    published = await requestJson(
      `${API_BASE}/v2/${item}:publish`,
      publishOptions,
      "Submitting the item"
    )
  } catch (error) {
    throw new Error(
      `${error.message}\nThe package is uploaded as a draft but was not submitted. ` +
        "Submit it in the Chrome Web Store developer dashboard." +
        (rollout === undefined
          ? ""
          : " A rollout percentage is only available for items with more than 10,000 seven-day active users.")
    )
  }

  const warnings = (published.warningInfo?.warnings ?? []).map(
    (warning) => `⚠ ${warning.reason}: ${warning.description}`
  )
  summarize([
    `Uploaded ${upload.crxVersion ?? "the package"} and submitted it. State: ${published.state}`,
    `Rollout: ${rollout === undefined ? "as configured in the developer dashboard" : `${rollout}%`}`,
    ...warnings,
  ])
}

main().catch((error) => fail(error.message))
