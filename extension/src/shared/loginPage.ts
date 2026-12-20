const loginPathRegex = /\/(login|auth)\//i

export function getOrigin(url: string): string {
  try {
    return new URL(url).origin
  } catch (err) {
    return ""
  }
}

// Whether a request to Moodle ended on the page where Moodle asks to log in
export function isLoginPage(url: string, moodleURL: string): boolean {
  return getOrigin(url) === getOrigin(moodleURL) && loginPathRegex.test(new URL(url).pathname)
}
