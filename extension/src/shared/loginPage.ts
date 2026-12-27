import { getOrigin, parseURL } from "./url"

const loginPathRegex = /\/(login|auth)\//i

export function isLoginPage(url: string, moodleURL: string): boolean {
  const response = parseURL(url)
  if (!response) return false
  return response.origin === getOrigin(moodleURL) && loginPathRegex.test(response.pathname)
}

const LOGIN_PATH = "/login/index.php"
const LOGOUT_PATH = "/login/logout.php"

/** The pages of a logged in student always link to the logout, even the one to change a password. */
export function isLoggedInPage(html: string): boolean {
  return html.includes(LOGOUT_PATH)
}

/**
 * Moodle can sign visitors in as a guest instead of asking for a login. Every page then links to
 * the login.
 */
export function isLoggedOutPage(html: string): boolean {
  return html.includes(LOGIN_PATH) && !isLoggedInPage(html)
}
