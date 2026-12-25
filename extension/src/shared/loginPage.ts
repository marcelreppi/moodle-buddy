const loginPathRegex = /\/(login|auth)\//i

function parseURL(url: string): URL | undefined {
  try {
    return new URL(url)
  } catch {
    return undefined
  }
}

export function getOrigin(url: string): string {
  return parseURL(url)?.origin ?? ""
}

export function isLoginPage(url: string, moodleURL: string): boolean {
  const response = parseURL(url)
  if (!response) return false
  return response.origin === getOrigin(moodleURL) && loginPathRegex.test(response.pathname)
}
