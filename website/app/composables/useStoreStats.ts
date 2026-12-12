const STORES = ["chrome", "firefox", "github"] as const

let refreshStarted = false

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
 * `/api/store-stats`. If that request fails, the numbers from the build stay.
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
      try {
        const live = await $fetch<Partial<StoreStats>>("/api/store-stats")
        stats.value = withFallback(live, stats.value)
      } catch {
        // Keep the numbers from the build.
      }
    })
  }

  return stats
}
