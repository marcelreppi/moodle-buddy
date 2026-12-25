import { getOrigin, parseURL } from "./url"

const loginPathRegex = /\/(login|auth)\//i

export function isLoginPage(url: string, moodleURL: string): boolean {
  const response = parseURL(url)
  if (!response) return false
  return response.origin === getOrigin(moodleURL) && loginPathRegex.test(response.pathname)
}
