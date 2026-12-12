import { expect, test } from "@playwright/test"
import { origin, setup } from "./site.js"

const browserId = "00000000-0000-4000-8000-000000000001"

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
      { path: "/feedback", body: { subject: "Uninstall", content: "Test feedback" } },
    ])
  )
  await expect.poll(() => page.evaluate(() => window.events.length)).toBeGreaterThan(0)
  await checkPageview(page, "/uninstall", { browserId })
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

test("failed feedback keeps the reason and text and allows retry", async ({ page }) => {
  const { requests } = await setup(page)
  await page.goto(origin + "/uninstall")
  await page.route(
    "**/feedback",
    (route) => route.fulfill({ status: 500, headers: { "Access-Control-Allow-Origin": "*" } }),
    { times: 1 }
  )
  await page.getByRole("button", { name: "Missing files" }).click()
  await page.locator("textarea").fill("Week 2")
  const submit = page.getByRole("button", { name: "Submit feedback" })
  await submit.click()
  await expect(page.getByRole("alert")).toBeVisible()
  await expect(page.locator("textarea")).toHaveValue("Week 2")
  expect(requests.some((r) => r.body.event === "feedback")).toBe(false)
  await submit.click()
  await expect(page.getByText(/Success!/)).toBeVisible()
  expect(requests.find((r) => r.path === "/feedback").body.content).toBe(
    "Reason: Missing files\n\nWeek 2"
  )
})

test("reason alone works even if analytics is offline", async ({ page }) => {
  const { requests } = await setup(page)
  await page.route("**/event", (route) => route.abort())
  await page.goto(origin + "/uninstall")
  await page.getByRole("button", { name: "No longer needed" }).click()
  await page.locator("form button[type=submit], form button[data-umami-event]").click()
  await expect(page.getByText(/Success!/)).toBeVisible()
  expect(requests).toEqual([
    { path: "/feedback", body: { subject: "Uninstall", content: "Reason: No longer needed" } },
  ])
})
