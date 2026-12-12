import { defineNuxtModule } from "nuxt/kit"
import { fetchStoreStats } from "../server/utils/storeStats"
import type { StoreStats } from "../shared/types/store-stats"

/**
 * Fetches ratings, user counts and GitHub stars once per build and exposes them through
 * `useAppConfig().storeStats`. The pages are rendered with this snapshot and refresh it in the
 * browser, see `useStoreStats`. Set `STORE_STATS=off` to build without network access.
 */
export default defineNuxtModule({
  meta: { name: "store-stats" },
  async setup(_options, nuxt) {
    const empty: StoreStats = { chrome: {}, firefox: {}, github: {} }

    if (process.env.STORE_STATS === "off" || nuxt.options._prepare) {
      nuxt.options.appConfig.storeStats = empty
      return
    }

    nuxt.options.appConfig.storeStats = await fetchStoreStats()
  },
})
