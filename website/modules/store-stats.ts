import { defineNuxtModule } from "nuxt/kit"
import { CHROME_EXTENSION_ID, FIREFOX_ADDON_SLUG, GITHUB_REPO } from "../constants"

/**
 * Public numbers shown on the website. Every field is optional: a number that could not be
 * fetched is left out and the website simply does not render it.
 */
export interface StoreStats {
  chrome: { rating?: string; ratingCount?: string; users?: string }
  firefox: { rating?: string; ratingCount?: string; users?: string }
  github: { stars?: string }
}

const REQUEST_TIMEOUT_MS = 8000
const COMPACT_NUMBER = /^\d[\d.,]*[KM]?$/i
const RATING = /^[0-5](\.\d)?$/

const numberFormat = new Intl.NumberFormat("en-US")

async function fetchText(url: string): Promise<string | undefined> {
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: { "Accept-Language": "en" },
    })
    return response.ok ? await response.text() : undefined
  } catch {
    return undefined
  }
}

async function fetchJson<T>(url: string): Promise<T | undefined> {
  const text = await fetchText(url)
  if (text === undefined) return undefined

  try {
    return JSON.parse(text) as T
  } catch {
    return undefined
  }
}

/** Reads the value of a shields.io badge, e.g. "4.9/5" or "6k". */
async function fetchShield(path: string): Promise<string | undefined> {
  const badge = await fetchJson<{ value?: string }>(`https://img.shields.io/${path}.json`)
  const value = badge?.value?.trim()
  return value && !/not found|invalid|inaccessible/i.test(value) ? value : undefined
}

function asRating(value: string | number | undefined): string | undefined {
  if (value === undefined) return undefined
  const number = typeof value === "number" ? value : Number.parseFloat(value)
  if (!Number.isFinite(number) || number <= 0 || number > 5) return undefined
  const rating = number.toFixed(1)
  return RATING.test(rating) ? rating : undefined
}

function asCompactNumber(value: string | number | undefined): string | undefined {
  if (value === undefined) return undefined
  const text = typeof value === "number" ? numberFormat.format(value) : value.trim().toUpperCase()
  return COMPACT_NUMBER.test(text) && !/^0+$/.test(text) ? text : undefined
}

async function fetchChromeStats(): Promise<StoreStats["chrome"]> {
  const [rating, ratingCount, users, storePage] = await Promise.all([
    fetchShield(`chrome-web-store/rating/${CHROME_EXTENSION_ID}`),
    fetchShield(`chrome-web-store/rating-count/${CHROME_EXTENSION_ID}`),
    fetchShield(`chrome-web-store/users/${CHROME_EXTENSION_ID}`),
    // The Chrome Web Store has no public API. The listing page is only used as a fallback
    // for numbers the badges do not return.
    fetchText(`https://chromewebstore.google.com/detail/${CHROME_EXTENSION_ID}?hl=en`),
  ])

  return {
    rating: asRating(rating) ?? asRating(storePage?.match(/([0-5](?:\.\d)?) out of 5/)?.[1]),
    ratingCount:
      asCompactNumber(ratingCount?.replace(/\s*total$/i, "")) ??
      asCompactNumber(storePage?.match(/>([\d.,]+[KM]?) ratings</)?.[1]),
    users:
      asCompactNumber(users) ??
      asCompactNumber(storePage?.match(/>([\d.,]+[KM]?)<\/span><span[^>]*>users</)?.[1]),
  }
}

async function fetchFirefoxStats(): Promise<StoreStats["firefox"]> {
  const addon = await fetchJson<{
    average_daily_users?: number
    ratings?: { average?: number; count?: number }
  }>(`https://addons.mozilla.org/api/v5/addons/addon/${FIREFOX_ADDON_SLUG}/`)

  return {
    rating: asRating(addon?.ratings?.average),
    ratingCount: asCompactNumber(addon?.ratings?.count),
    users: asCompactNumber(addon?.average_daily_users),
  }
}

async function fetchGithubStats(): Promise<StoreStats["github"]> {
  const repo = await fetchJson<{ stargazers_count?: number }>(
    `https://api.github.com/repos/${GITHUB_REPO}`
  )

  return {
    stars:
      asCompactNumber(repo?.stargazers_count) ??
      asCompactNumber(await fetchShield(`github/stars/${GITHUB_REPO}`)),
  }
}

/**
 * Fetches ratings, user counts and GitHub stars once per build and exposes them through
 * `useAppConfig().storeStats`. Set `STORE_STATS=off` to build without network access.
 */
export default defineNuxtModule({
  meta: { name: "store-stats" },
  async setup(_options, nuxt) {
    const empty: StoreStats = { chrome: {}, firefox: {}, github: {} }

    if (process.env.STORE_STATS === "off" || nuxt.options._prepare) {
      nuxt.options.appConfig.storeStats = empty
      return
    }

    const [chrome, firefox, github] = await Promise.all([
      fetchChromeStats(),
      fetchFirefoxStats(),
      fetchGithubStats(),
    ])

    nuxt.options.appConfig.storeStats = { chrome, firefox, github } satisfies StoreStats
  },
})
