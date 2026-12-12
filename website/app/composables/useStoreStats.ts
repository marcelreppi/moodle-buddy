const STORES = ["chrome", "firefox", "github"] as const

let refreshStarted = false
const cacheKey = "mb-store-stats"
const week = 7 * 24 * 60 * 60 * 1000

function lastCompleteStats(): StoreStats | undefined {
  try {
    const cached = JSON.parse(localStorage.getItem(cacheKey) || "null")
    if (cached?.saved > Date.now() - week) return cached.stats
  } catch {
    // Storage is optional.
  }
}

function withFallback(live: Partial<StoreStats> | undefined, fallback: StoreStats): StoreStats {
  // A number that is missing from the live answer keeps its previous value.
  const merged = { chrome: {}, firefox: {}, github: {} } as StoreStats
  for (const store of STORES) {
    const values = Object.entries(live?.[store] ?? {}).filter(([, value]) => Boolean(value))
    Object.assign(merged[store], fallback[store], Object.fromEntries(values))
  }
  return merged
}

/**
 * Ratings, user counts and GitHub stars. Any of them may be missing.
 *
 * Pages are rendered with the numbers from the last build, so they are there without waiting.
 * In the browser the numbers are then replaced once with the current ones from
 * `/api/store-stats`. A recent complete response takes precedence over the build snapshot.
 */
export function useStoreStats(): Ref<StoreStats> {
  const stats = useState<StoreStats>("store-stats", () =>
    withFallback(useAppConfig().storeStats as Partial<StoreStats> | undefined, {
      chrome: {},
      firefox: {},
      github: {},
    })
  )

  if (import.meta.client && !refreshStarted) {
    refreshStarted = true
    onNuxtReady(async () => {
      stats.value = withFallback(lastCompleteStats(), stats.value)
      try {
        const live = await $fetch<Partial<StoreStats>>("/api/store-stats")
        stats.value = withFallback(live, stats.value)
        if (
          live.github?.stars &&
          [live.chrome, live.firefox].every((s) => s?.rating && s.ratingCount && s.users)
        ) {
          localStorage.setItem(cacheKey, JSON.stringify({ saved: Date.now(), stats: live }))
        }
      } catch {
        // Keep the last available numbers.
      }
    })
  }

  return stats
}
