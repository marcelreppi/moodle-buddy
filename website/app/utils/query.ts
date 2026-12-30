import type { LocationQuery } from "vue-router"

export const BROWSER_ID_QUERY_PARAM = "browserId"
export const VERSION_QUERY_PARAM = "version"
export const UNKNOWN_BROWSER_ID = "unknown"

/** Returns a query parameter as a string, taking the first value if it was given several times. */
export function getSingleQueryValue(query: LocationQuery, name: string): string {
  const value = query[name]

  if (Array.isArray(value)) {
    return value.find((queryValue): queryValue is string => typeof queryValue === "string") ?? ""
  }

  return typeof value === "string" ? value : ""
}
