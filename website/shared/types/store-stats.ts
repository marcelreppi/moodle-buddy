/**
 * Public numbers shown on the website. Every field is optional: a number that could not be
 * fetched is left out and the website simply does not render it.
 */
export interface StoreStats {
  chrome: { rating?: string; ratingCount?: string; users?: string }
  firefox: { rating?: string; ratingCount?: string; users?: string }
  github: { stars?: string }
}
