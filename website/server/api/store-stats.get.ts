const HOUR = 60 * 60

/**
 * The current ratings, user counts and GitHub stars. The website asks for them after a page has
 * loaded, so the numbers are up to date and not as old as the last build.
 */
export default defineEventHandler(async (event) => {
  const stats = await fetchStoreStats()

  // The stores are asked at most once per hour. An answer with missing numbers is kept only
  // briefly, so a failed request is tried again soon.
  const maxAge = isCompleteStoreStats(stats) ? HOUR : 60
  setResponseHeader(
    event,
    "Cache-Control",
    `public, max-age=60, s-maxage=${maxAge}, stale-while-revalidate=${maxAge * 24}`
  )

  return stats
})
