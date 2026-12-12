import http from "node:http"

/**
 * The address every matrix site believes it has (see seed/config.php). Requests go to a
 * local port but carry this host name, so the pages Moodle renders do not depend on the port.
 */
export const SITE_ORIGIN = "https://moodle.example.edu"

const siteHost = new URL(SITE_ORIGIN).host

/**
 * A browser-like HTTP session against a matrix site: keeps cookies and follows redirects.
 */
export class Session {
  constructor(port) {
    this.port = port
    this.cookies = new Map()
  }

  request(method, path, body) {
    const headers = {
      Host: siteHost,
      "User-Agent": "moodle-buddy-matrix",
      Accept: "text/html,application/json",
      "Accept-Language": "en",
    }
    if (this.cookies.size > 0) {
      headers.Cookie = Array.from(this.cookies, ([name, value]) => `${name}=${value}`).join("; ")
    }
    if (body !== undefined) {
      headers["Content-Type"] = body.type
      headers["Content-Length"] = Buffer.byteLength(body.content)
    }

    return new Promise((resolve, reject) => {
      const req = http.request(
        { host: "127.0.0.1", port: this.port, method, path, headers, timeout: 300_000 },
        (res) => {
          const chunks = []
          res.on("data", (chunk) => chunks.push(chunk))
          res.on("end", () => {
            for (const cookie of res.headers["set-cookie"] ?? []) {
              const [pair] = cookie.split(";")
              const index = pair.indexOf("=")
              this.cookies.set(pair.slice(0, index).trim(), pair.slice(index + 1).trim())
            }
            resolve({
              status: res.statusCode,
              headers: res.headers,
              body: Buffer.concat(chunks).toString("utf8"),
            })
          })
        }
      )
      req.on("timeout", () => req.destroy(new Error(`Timeout requesting ${path}`)))
      req.on("error", reject)
      if (body !== undefined) req.write(body.content)
      req.end()
    })
  }

  /**
   * Requests a path and follows redirects within the site.
   * Returns the final response together with the path it was served from.
   */
  async fetch(method, path, body) {
    let current = path
    let response = await this.request(method, current, body)
    for (let hops = 0; hops < 10 && response.status >= 300 && response.status < 400; hops++) {
      const location = new URL(response.headers.location, SITE_ORIGIN + current)
      if (location.origin !== SITE_ORIGIN) {
        throw new Error(`${path} redirects away from the site to ${location.href}`)
      }
      current = location.pathname + location.search
      response = await this.request("GET", current)
    }
    return { ...response, path: current }
  }

  get(path) {
    return this.fetch("GET", path)
  }

  postForm(path, fields) {
    return this.fetch("POST", path, {
      type: "application/x-www-form-urlencoded",
      content: new URLSearchParams(fields).toString(),
    })
  }

  postJson(path, payload) {
    return this.fetch("POST", path, {
      type: "application/json",
      content: JSON.stringify(payload),
    })
  }
}

/**
 * Logs in through the regular login form and returns the session key of the new session.
 */
export async function login(session, username, password) {
  const form = await session.get("/login/index.php")
  const token = form.body.match(/name="logintoken"\s+value="([^"]+)"/)?.[1]
  const fields = { username, password, anchor: "" }
  if (token) fields.logintoken = token

  const landing = await session.postForm("/login/index.php", fields)
  const sesskey = landing.body.match(/"sesskey":"([^"]+)"/)?.[1]
  if (!sesskey || !landing.body.includes("login/logout.php")) {
    throw new Error(
      `Login as ${username} failed (ended on ${landing.path}, HTTP ${landing.status})`
    )
  }
  return sesskey
}
