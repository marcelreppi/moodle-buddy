export function parseURL(href: string | null | undefined): URL | undefined {
  try {
    return href ? new URL(href) : undefined
  } catch {
    return undefined
  }
}

export function getOrigin(url: string): string {
  return parseURL(url)?.origin ?? ""
}
