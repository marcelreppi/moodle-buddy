export function isVersionLowerThan(version: string, otherVersion: string): boolean {
  return version.localeCompare(otherVersion, "en", { numeric: true }) < 0
}
