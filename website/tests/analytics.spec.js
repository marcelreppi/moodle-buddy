import { expect, test } from "@playwright/test"
import { resolve } from "node:path"

const origin = "https://moodlebuddy.com"
const browserId = "00000000-0000-4000-8000-000000000001"

// Model Umami's automatic pageviews on load and on URL changes. Record synchronously
// so even a temporary URL during Nuxt hydration is visible to the assertions.
function tracker() {
  const track = (name, data) => window.events.push({ name, data, url: location.href })
  window.umami = { track }
  track()
  for (const method of ["pushState", "replaceState"]) {
    const original = history[method]
    history[method] = function (...args) {
      const previous = location.href
      original.apply(this, args)
      if (location.href !== previous) track()
    }
  }
}

async function setup(page, { delayed = false, failing = [] } = {}) {
  const requests = []
  const gate = Promise.withResolvers()
  const requested = Promise.withResolvers()
  await page.addInitScript(() => {
    window.events = []
  })
  // Serve the build locally and intercept every request, including feedback.
  await page.context().route("**/*", async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.href === "https://umami.marcelreppi.com/script.js") {
      requested.resolve()
      if (delayed) await gate.promise
      return route.fulfill({ contentType: "application/javascript", body: `(${tracker})()` })
    }
    if (url.origin === "https://api.moodlebuddy.com" && request.method() === "POST") {
      requests.push({ path: url.pathname, body: request.postDataJSON() })
      const status = failing.includes(url.pathname) ? 500 : 200
      return route.fulfill({ status, json: {}, headers: { "Access-Control-Allow-Origin": "*" } })
    }
    if (url.origin !== origin || url.pathname.startsWith("/api/")) return route.abort()
    const path = request.isNavigationRequest() ? url.pathname + "/index.html" : url.pathname
    return route.fulfill({ path: resolve(".output/public", "." + path) })
  })
  return { requests, requested: requested.promise, release: gate.resolve }
}

async function checkPageview(page, path, query) {
  const views = await page.evaluate(() => window.events.filter((event) => !event.name))
  expect(views).toHaveLength(1)
  const url = new URL(views[0].url)
  expect(url.pathname).toBe(path)
  expect(Object.fromEntries(url.searchParams)).toEqual(query)
}

for (const delayed of [false, true]) {
  test(`install with ${delayed ? "delayed" : "immediate"} tracker preserves parameters and sends one event`, async ({
    page,
    browserName,
  }) => {
    const { requested, release } = await setup(page, { delayed })
    const data = { ref: "extension test", browserId, version: "1.59.0" }
    const scheme = browserName === "firefox" ? "moz" : "chrome"
    const informationUrl = `${scheme}-extension://example/pages/information/information.html`
    const query = { ...data, informationUrl }
    await page.goto(origin + "/install?" + new URLSearchParams(query), {
      waitUntil: "domcontentloaded",
    })
    await expect(page.locator('[data-umami-event="install-info"]')).toHaveAttribute(
      "href",
      informationUrl
    )
    await requested
    release()
    const installs = () =>
      page.evaluate(() =>
        window.events.filter((e) => e.name === "extension-install").map((e) => e.data)
      )
    await expect.poll(installs).toEqual([data])
    await checkPageview(page, "/install", query)
  })
}

test("install without metadata uses defaults and rejects a web information link", async ({
  page,
}) => {
  await setup(page)
  await page.goto(origin + "/install?informationUrl=https%3A%2F%2Fexample.org")
  await expect(page.locator('[data-umami-event="install-info"]')).toHaveAttribute("href", "/#about")
  await expect
    .poll(() =>
      page.evaluate(() => window.events.find((e) => e.name === "extension-install")?.data)
    )
    .toEqual({ ref: "moodle-buddy-extension", browserId: "unknown", version: "" })
})

test("uninstall and feedback preserve the browser and ID", async ({ page, browserName }) => {
  const browser = browserName === "firefox" ? "firefox" : "chrome"
  const { requests } = await setup(page)
  await page.goto(origin + "/uninstall?browserId=" + browserId)
  const metadata = { browser, browserId, dev: false }
  const uninstall = { path: "/event", body: { ...metadata, event: "uninstall" } }
  await expect.poll(() => requests).toEqual([uninstall])
  await page.locator("textarea").fill("Test feedback")
  await page.locator('[data-umami-event="uninstall-feedback"]').click()
  await expect(page.getByText("Success!", { exact: false })).toBeVisible()
  await expect.poll(() => requests.length).toBe(3)
  expect(requests).toEqual(
    expect.arrayContaining([
      uninstall,
      { path: "/event", body: { ...metadata, event: "feedback" } },
      {
        path: "/feedback",
        body: { ...metadata, subject: "Uninstall", content: "Test feedback" },
      },
    ])
  )
  await expect.poll(() => page.evaluate(() => window.events.length)).toBeGreaterThan(0)
  await checkPageview(page, "/uninstall", { browserId })
})

test("uninstall sends the extension version from the link", async ({ page, browserName }) => {
  const browser = browserName === "firefox" ? "firefox" : "chrome"
  const version = "1.2.3"
  const { requests } = await setup(page)
  await page.goto(origin + "/uninstall?browserId=" + browserId + "&version=" + version)
  const uninstall = {
    path: "/event",
    body: { browser, browserId, version, dev: false, event: "uninstall" },
  }
  await expect.poll(() => requests).toEqual([uninstall])
})

test("failed feedback keeps the text and can be sent again", async ({ page }) => {
  const failing = ["/feedback"]
  const { requests } = await setup(page, { failing })
  await page.goto(origin + "/uninstall?browserId=" + browserId)
  await page.locator("textarea").fill("Test feedback")
  await page.locator('[data-umami-event="uninstall-feedback"]').click()
  await expect(page.getByRole("alert")).toContainText("could not be sent")
  await expect(page.getByText("Success!", { exact: false })).toBeHidden()
  await expect(page.locator("textarea")).toHaveValue("Test feedback")
  expect(requests.filter((r) => r.body.event === "feedback")).toEqual([])

  failing.length = 0
  await page.locator('[data-umami-event="uninstall-feedback"]').click()
  await expect(page.getByText("Success!", { exact: false })).toBeVisible()
  const feedback = requests.filter((r) => r.path === "/feedback")
  expect(feedback.map((r) => r.body.content)).toEqual(["Test feedback", "Test feedback"])
})

test("feedback succeeds even if the analytics event fails", async ({ page }) => {
  const { requests } = await setup(page, { failing: ["/event"] })
  await page.goto(origin + "/uninstall?browserId=" + browserId)
  await page.locator("textarea").fill("Test feedback")
  await page.locator('[data-umami-event="uninstall-feedback"]').click()
  await expect(page.getByText("Success!", { exact: false })).toBeVisible()
  await expect.poll(() => requests.filter((r) => r.body.event === "feedback").length).toBe(1)
})

test("existing homepage click targets keep their event names", async ({ page }) => {
  await setup(page)
  await page.goto(origin)
  const names = await page
    .locator("[data-umami-event]")
    .evaluateAll((els) => els.map((el) => el.dataset.umamiEvent))
  expect(names).toEqual(
    expect.arrayContaining([
      "chrome-download",
      "firefox-download",
      "email",
      "github",
      "navbar-about",
      "navbar-contact",
      "navbar-download",
      "navbar-icon",
      "share-facebook",
      "share-linkedin",
      "share-reddit",
      "share-telegram",
      "share-twitter",
      "share-whatsapp",
    ])
  )
})
