import type { StoreStats } from "~~/modules/store-stats"

/** Ratings, user counts and GitHub stars fetched at build time. Any of them may be missing. */
export function useStoreStats(): StoreStats {
  const stats = useAppConfig().storeStats as Partial<StoreStats> | undefined

  return {
    chrome: stats?.chrome ?? {},
    firefox: stats?.firefox ?? {},
    github: stats?.github ?? {},
  }
}
