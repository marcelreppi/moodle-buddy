import { resolve } from "node:path"

export const origin = "https://moodlebuddy.com"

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

export async function setup(page, { delayed = false, stats } = {}) {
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
      return route.fulfill({ json: {}, headers: { "Access-Control-Allow-Origin": "*" } })
    }
    if (url.pathname === "/api/store-stats" && stats) return route.fulfill({ json: stats })
    if (url.origin !== origin || url.pathname.startsWith("/api/")) return route.abort()
    const path = request.isNavigationRequest() ? url.pathname + "/index.html" : url.pathname
    return route.fulfill({ path: resolve(".output/public", "." + path) })
  })
  return { requests, requested: requested.promise, release: gate.resolve }
}

export const stats = {
  chrome: { rating: "4.8", ratingCount: "456", users: "6K" },
  firefox: { rating: "4.9", ratingCount: "150", users: "999" },
  github: { stars: "75" },
}
