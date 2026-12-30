import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, test } from "vitest"
import { isLoggedOutPage } from "../loginPage"

const ALL_FIXTURES_TIMEOUT_MS = 30_000
const MATRIX_FIXTURES = path.resolve(__dirname, "../../../test/moodle-matrix/fixtures")
const LOGIN_LINK = '<a href="https://moodle.example.edu/login/index.php">Log in</a>'
const LOGOUT_LINK = '<a href="https://moodle.example.edu/login/logout.php?sesskey=abc">Log out</a>'

describe("isLoggedOutPage", () => {
  test("recognises a page shown to a guest", () => {
    expect(isLoggedOutPage(`You are currently using guest access (${LOGIN_LINK})`)).toBe(true)
  })

  test("accepts a page of a logged in student that also links to the login", () => {
    expect(isLoggedOutPage(`${LOGIN_LINK}${LOGOUT_LINK}`)).toBe(false)
  })

  test("does not judge a page without either link", () => {
    expect(isLoggedOutPage("<h1>Down for maintenance</h1>")).toBe(false)
  })

  test(
    "accepts every page a logged in student sees in the supported Moodle versions",
    { timeout: ALL_FIXTURES_TIMEOUT_MS },
    () => {
      const pages = readdirSync(MATRIX_FIXTURES, { recursive: true, encoding: "utf8" }).filter(
        (file) => file.endsWith(".html")
      )
      const loggedOutPages = pages.filter((page) =>
        isLoggedOutPage(readFileSync(path.join(MATRIX_FIXTURES, page), "utf8"))
      )

      expect(pages).not.toHaveLength(0)
      expect(loggedOutPages).toEqual([])
    }
  )
})
