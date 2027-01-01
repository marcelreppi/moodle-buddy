import fs from "node:fs"
import http from "node:http"
import type { AddressInfo } from "node:net"
import path from "node:path"

import { MOODLE_HOST, MOODLE_ORIGIN, Site, rewriteOrigin } from "./site"

/** Host that the test build of the extension sends its tracking requests to. */
export const BACKEND_HOST = "backend.moodlebuddy.test"
/** Stands in for any website outside of Moodle, e.g. the target of a URL activity. */
export const EXTERNAL_HOST = "external.test"
export const EXTERNAL_ORIGIN = `http://${EXTERNAL_HOST}`

const KNOWN_HOSTS = [MOODLE_HOST, BACKEND_HOST, EXTERNAL_HOST]

export interface RecordedRequest {
  method: string
  host: string
  /** Path including the query string */
  path: string
}

export interface BackendCall {
  /** `/event`, `/page`, `/download`, `/log` or `/feedback` */
  path: string
  payload: Record<string, any>
}

export interface Override {
  method?: "HEAD" | "GET"
  /** Keep a request pending while the test inspects progress. */
  waitFor?: Promise<void>
  /** Serve this HTML file of the fixture directory */
  file?: string
  status?: number
  redirect?: string
  body?: string
  contentType?: string
  /** Close the connection without a response, like a network failure */
  networkError?: boolean
}

const CONTENT_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  mp4: "video/mp4",
  mp3: "audio/mpeg",
  csv: "text/csv",
  zip: "application/zip",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
}

const DEFAULT_LAST_MODIFIED = "Mon, 03 Mar 2025 10:00:00 GMT"

/** The content of every dummy file names the URL it was served from. */
export function dummyFileContent(host: string, pathname: string): string {
  return `Moodle Buddy e2e dummy file\nsource: http://${host}${pathname}\n`
}

function crc32(data: Buffer): number {
  let crc = ~0
  for (const byte of data) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1))
    }
  }
  return ~crc >>> 0
}

/** Builds a valid ZIP archive with a single uncompressed file. */
export function createZip(fileName: string, content: string): Buffer {
  const name = Buffer.from(fileName)
  const data = Buffer.from(content)
  const checksum = crc32(data)

  const local = Buffer.alloc(30)
  local.writeUInt32LE(0x04034b50, 0)
  local.writeUInt16LE(20, 4) // version needed
  local.writeUInt16LE(0x21, 12) // 1980-01-01
  local.writeUInt32LE(checksum, 14)
  local.writeUInt32LE(data.length, 18)
  local.writeUInt32LE(data.length, 22)
  local.writeUInt16LE(name.length, 26)

  const central = Buffer.alloc(46)
  central.writeUInt32LE(0x02014b50, 0)
  central.writeUInt16LE(20, 4) // version made by
  central.writeUInt16LE(20, 6) // version needed
  central.writeUInt16LE(0x21, 14)
  central.writeUInt32LE(checksum, 16)
  central.writeUInt32LE(data.length, 20)
  central.writeUInt32LE(data.length, 24)
  central.writeUInt16LE(name.length, 28)

  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(1, 8)
  end.writeUInt16LE(1, 10)
  end.writeUInt32LE(central.length + name.length, 12)
  end.writeUInt32LE(local.length + name.length + data.length, 16)

  return Buffer.concat([local, name, data, central, name, end])
}

function toGuestPage(html: string): string {
  return html.replaceAll(/\/login\/logout\.php[^"]*/g, "/login/index.php")
}

function matchesPath(entryPath: string, url: URL): boolean {
  const entry = new URL(entryPath, MOODLE_ORIGIN)
  const normalize = (pathname: string) => pathname.replace(/\/(index\.php)?$/, "")
  if (normalize(entry.pathname) !== normalize(url.pathname)) return false

  for (const [key, value] of entry.searchParams) {
    if (url.searchParams.get(key) !== value) return false
  }
  return true
}

/**
 * A small stand-in for a Moodle site, a website outside of Moodle and the Moodle Buddy backend.
 *
 * The test browser resolves every host name to this server, so the extension talks to it exactly
 * like it talks to a real Moodle: page loads, `fetch` from the content scripts and the service
 * worker, and downloads started through `chrome.downloads`.
 */
export class FakeMoodle {
  readonly requests: RecordedRequest[] = []
  readonly backendCalls: BackendCall[] = []
  /** Requests to hosts that the tests do not know: nothing should ever cause one */
  readonly unexpectedRequests: RecordedRequest[] = []
  /** While true every Moodle page redirects to the login page, like an expired session */
  loggedOut = false
  /** While true Moodle shows its pages to a guest, like an expired session with guest auto-login */
  showsPagesToGuest = false

  private overrides = new Map<string, Override>()
  private lastModified = new Map<string, string>()

  private constructor(
    readonly site: Site,
    private server: http.Server
  ) {}

  static async start(site: Site): Promise<FakeMoodle> {
    const server = http.createServer()
    const moodle = new FakeMoodle(site, server)
    server.on("request", (req, res) => {
      moodle.handle(req, res).catch((error) => {
        res.writeHead(500, { "content-type": "text/plain" })
        res.end(String(error))
      })
    })
    // The browser also sends HTTPS traffic for unknown hosts here. It can never succeed.
    server.on("clientError", (_error, socket) => socket.destroy())
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
    return moodle
  }

  get port(): number {
    return (this.server.address() as AddressInfo).port
  }

  async stop(): Promise<void> {
    this.server.closeAllConnections()
    await new Promise((resolve) => this.server.close(resolve))
  }

  /** Replaces the response for a Moodle path, e.g. to serve a later version of a course page. */
  override(pathAndQuery: string, override: Override): void {
    this.overrides.set(pathAndQuery, override)
  }

  /** Sets the `Last-Modified` header of the file behind a Moodle path. */
  setLastModified(pathAndQuery: string, httpDate: string): void {
    this.lastModified.set(pathAndQuery, httpDate)
  }

  requestsTo(pathPrefix: string, host = MOODLE_HOST): RecordedRequest[] {
    return this.requests.filter((r) => r.host === host && r.path.startsWith(pathPrefix))
  }

  /** Names of the tracking events the extension sent to the backend. */
  trackedEvents(): string[] {
    return this.backendCalls.filter((c) => c.path === "/event").map((c) => c.payload.event)
  }

  private async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const host = (req.headers.host ?? "").replace(/:\d+$/, "")
    const url = new URL(req.url ?? "/", `http://${host}`)
    const request: RecordedRequest = {
      method: req.method ?? "GET",
      host,
      path: `${url.pathname}${url.search}`,
    }
    this.requests.push(request)

    if (!KNOWN_HOSTS.includes(host)) {
      this.unexpectedRequests.push(request)
      res.writeHead(404, { "content-type": "text/plain" })
      res.end("Unknown host")
      return
    }

    if (host === BACKEND_HOST) {
      const chunks: Buffer[] = []
      for await (const chunk of req) chunks.push(chunk as Buffer)
      const body = Buffer.concat(chunks).toString("utf8")
      this.backendCalls.push({ path: url.pathname, payload: body ? JSON.parse(body) : {} })
      res.writeHead(200, { "content-type": "application/json" })
      res.end("{}")
      return
    }

    if (host === EXTERNAL_HOST) {
      if (url.pathname.startsWith("/files/")) {
        this.sendFile(req, res, host, url)
      } else {
        this.sendHtml(res, 200, "<html><body><h1>A website outside of Moodle</h1></body></html>")
      }
      return
    }

    this.handleMoodle(req, res, url)
  }

  private handleMoodle(req: http.IncomingMessage, res: http.ServerResponse, url: URL): void {
    const pathAndQuery = `${url.pathname}${url.search}`

    for (const [overridePath, override] of this.overrides) {
      const isForOtherMethod = override.method !== undefined && override.method !== req.method
      if (isForOtherMethod) continue
      if (matchesPath(overridePath, url)) {
        const respond = () => this.sendOverride(req, res, url, override)
        if (override.waitFor) void override.waitFor.then(respond)
        else respond()
        return
      }
    }

    if (url.pathname === "/favicon.ico" || url.pathname.startsWith("/theme/")) {
      res.writeHead(204)
      res.end()
      return
    }

    const isLoginPage = url.pathname === "/login/index.php"
    if (this.loggedOut && !isLoginPage) {
      this.redirect(res, `${MOODLE_ORIGIN}/login/index.php`)
      return
    }

    const page = this.site.pages.find((p) => matchesPath(p.path, url))
    if (page) {
      this.sendPage(res, page.file)
      return
    }

    const id = url.searchParams.get("id") ?? "0"

    if (url.pathname.includes("/pluginfile.php/")) {
      this.sendFile(req, res, MOODLE_HOST, url)
      return
    }

    if (url.pathname === "/mod/resource/view.php") {
      // Moodle answers the link of a file with a redirect to the file itself
      const fileName = this.site.resources[id] ?? `resource-${id}.pdf`
      const contextId = 5000 + Number(id)
      this.redirect(
        res,
        `${MOODLE_ORIGIN}/pluginfile.php/${contextId}/mod_resource/content/1/${fileName}`
      )
      return
    }

    if (url.pathname === "/mod/url/view.php" && this.site.urls[id]) {
      this.redirect(res, this.site.urls[id])
      return
    }

    if (url.pathname === "/mod/folder/download_folder.php") {
      const zip = createZip("README.txt", dummyFileContent(MOODLE_HOST, pathAndQuery))
      res.writeHead(200, {
        "content-type": CONTENT_TYPES.zip,
        "content-disposition": `attachment; filename="folder-${id}.zip"`,
        "content-length": zip.length,
        "last-modified": this.lastModified.get(pathAndQuery) ?? DEFAULT_LAST_MODIFIED,
      })
      res.end(req.method === "HEAD" ? undefined : zip)
      return
    }

    if (url.pathname === "/lib/ajax/service.php") {
      res.writeHead(200, { "content-type": "application/json" })
      res.end(JSON.stringify([{ error: false, data: { html: "", javascript: "" } }]))
      return
    }

    if (isLoginPage) {
      this.sendHtml(
        res,
        200,
        '<html><body id="page-login-index"><div id="region-main"><form id="login"></form></div></body></html>'
      )
      return
    }

    this.sendNotFound(res)
  }

  private sendOverride(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    url: URL,
    override: Override
  ): void {
    if (override.networkError) {
      req.socket.destroy()
      return
    }

    if (override.redirect) {
      this.redirect(res, override.redirect)
      return
    }

    if (override.file) {
      this.sendPage(res, override.file, override.status)
      return
    }

    if (override.body !== undefined || override.status === undefined || override.status >= 400) {
      const body = override.body ?? `Error ${override.status}`
      res.writeHead(override.status ?? 200, {
        "content-type": override.contentType ?? "text/html; charset=utf-8",
        "cache-control": "no-store",
      })
      res.end(body)
      return
    }

    res.writeHead(override.status)
    res.end()
  }

  private sendPage(res: http.ServerResponse, file: string, status = 200): void {
    const html = fs.readFileSync(path.join(this.site.dir, file), "utf8")
    const page = rewriteOrigin(html, this.site.origin)
    this.sendHtml(res, status, this.showsPagesToGuest ? toGuestPage(page) : page)
  }

  private sendHtml(res: http.ServerResponse, status: number, html: string): void {
    res.writeHead(status, {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      // Saved pages keep their scripts so the extension can read them, but nothing of it runs
      "content-security-policy": "script-src 'none'",
    })
    res.end(html)
  }

  private sendNotFound(res: http.ServerResponse): void {
    const errorPage = path.join(this.site.dir, "error.html")
    if (this.site.hasManifest && fs.existsSync(errorPage)) {
      this.sendPage(res, "error.html", 404)
    } else {
      this.sendHtml(res, 404, "<html><body><h1>Not found</h1></body></html>")
    }
  }

  private sendFile(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    host: string,
    url: URL
  ): void {
    const pathAndQuery = `${url.pathname}${url.search}`
    const fileName = decodeURIComponent(url.pathname.split("/").pop() ?? "file")
    const extension = fileName.split(".").pop()?.toLowerCase() ?? ""
    const body = Buffer.from(dummyFileContent(host, url.pathname))

    res.writeHead(200, {
      "content-type": CONTENT_TYPES[extension] ?? "application/octet-stream",
      "content-length": body.length,
      "last-modified":
        this.lastModified.get(pathAndQuery) ??
        this.lastModified.get(url.pathname) ??
        DEFAULT_LAST_MODIFIED,
      ...(url.searchParams.get("forcedownload") === "1"
        ? { "content-disposition": `attachment; filename="${fileName.replace(/"/g, "")}"` }
        : {}),
    })
    res.end(req.method === "HEAD" ? undefined : body)
  }

  private redirect(res: http.ServerResponse, location: string): void {
    res.writeHead(303, { location, "cache-control": "no-store" })
    res.end()
  }
}
