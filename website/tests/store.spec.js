import { expect, test } from "@playwright/test"
import { fetchStoreStats, isCompleteStoreStats } from "../server/utils/storeStats"

const originalFetch = globalThis.fetch
test.afterEach(() => {
  globalThis.fetch = originalFetch
})

test("complete badges avoid fetching the Chrome listing", async () => {
  const calls = []
  globalThis.fetch = async (url) => {
    calls.push(url)
    if (url.includes("addons.mozilla.org"))
      return Response.json({ average_daily_users: 1234, ratings: { average: 4.85, count: 176 } })
    if (url.includes("api.github.com")) return Response.json({ stargazers_count: 80 })
    return Response.json({
      value: url.includes("/rating-count/")
        ? "482 total"
        : url.includes("/rating/")
          ? "4.9/5"
          : "6k",
    })
  }
  const stats = await fetchStoreStats()
  expect(stats.chrome).toEqual({ rating: "4.9", ratingCount: "482", users: "6K" })
  expect(stats.firefox.users).toBe("1,234")
  expect(isCompleteStoreStats(stats)).toBe(true)
  expect(isCompleteStoreStats({ ...stats, github: {} })).toBe(false)
  expect(calls.some((url) => url.includes("chromewebstore.google.com"))).toBe(false)
})

test("missing and invalid badges use the listing without replacing good data", async () => {
  globalThis.fetch = async (url) => {
    if (url.includes("chromewebstore.google.com"))
      return new Response(
        '<span>4.8 out of 5</span><span>123 ratings</span><span>7,000</span><span class="label">users</span>'
      )
    if (url.includes("/rating/")) return Response.json({ value: "4.9/5" })
    if (url.includes("/rating-count/")) return Response.json({ value: "not found" })
    if (url.includes("/users/")) return Response.json({ value: 123 })
    if (url.includes("addons.mozilla.org")) return new Response("invalid JSON")
    throw new Error("offline")
  }
  const stats = await fetchStoreStats()
  expect(stats.chrome).toEqual({ rating: "4.9", ratingCount: "123", users: "7,000" })
  expect(isCompleteStoreStats(stats)).toBe(false)
})
