import { parseHTML } from "linkedom"
import { describe, expect, it } from "vitest"

import { getMoodleDiagnostics } from "../moodleDiagnostics"
import { createPageSkeleton } from "../pageSkeleton"

const ORIGIN = "https://moodle.example.edu"
const PAGE_URL = `${ORIGIN}/course/view.php?id=4711`

function createSkeleton(body: string, { head = "", url = PAGE_URL } = {}) {
  const { document } = parseHTML(
    `<!doctype html><html><head>${head}</head><body id="page-course-view-topics" class="format-topics course-4711">${body}</body></html>`
  )
  const skeleton = createPageSkeleton(document, url)
  return { ...skeleton, page: parseHTML(skeleton.content).document }
}

describe("createPageSkeleton", () => {
  const PERSONAL_DATA = [
    "Jane",
    "Miller",
    "jane.miller",
    "s1234567",
    "987654",
    "+49",
    "30123",
    "secretkey",
    "Bachelor",
  ]

  it.each([
    ["text", "<p>Jane Miller, s1234567, jane.miller@example.edu, +49 30123</p>"],
    ["a file name in the text", "<span class='instancename'>Slides Miller.pdf</span>"],
    ["a label", "<li id='section-1' aria-label='Jane Miller'></li>"],
    ["a title", "<a title='Jane Miller'>x</a>"],
    ["an activity name", "<div data-activityname='Exam Jane Miller'></div>"],
    ["a picture description", "<img alt='Jane Miller' src='data:image/png;base64,Miller'>"],
    ["an unknown attribute", "<div data-fullname='Jane Miller' data-new='s1234567'></div>"],
    ["a class", "<div class='Miller jane.miller@example.edu'></div>"],
    ["an ID", "<div id='Jane'></div><div id='user-987654'></div>"],
    ["a comment", "<!-- Jane Miller -->"],
    ["a script", "<script>const user = 'Jane Miller'</script>"],
    ["a style", "<style>.a::after { content: 'Miller' }</style>"],
    ["a text field", "<textarea>Jane Miller</textarea><input value='Jane Miller'>"],
    ["a number field", "<input name='idnumber' value='987654'>"],
    ["a list of choices", "<select><option value='987654'>Jane Miller</option></select>"],
    ["a picture with text", "<svg><title>Jane Miller</title><text>Miller</text></svg>"],
    ["an email link", "<a href='mailto:jane.miller@example.edu'>x</a>"],
    ["a script link", "<a href='javascript:open(\"Miller\")'>x</a>"],
    ["a profile link", `<a href='${ORIGIN}/user/view.php?id=987654&course=4711'>x</a>`],
    ["a personal parameter", `<a href='${ORIGIN}/mod/forum/view.php?userid=987654'>x</a>`],
    ["a text parameter", `<a href='${ORIGIN}/course/search.php?q=Miller'>x</a>`],
    ["a login", `<a href='https://jane:secretkey@moodle.example.edu/my/'>x</a>`],
    ["a session", `<a href='${ORIGIN}/login/logout.php?sesskey=secretkey'>x</a>`],
    ["a fragment", `<a href='${PAGE_URL}#Miller'>x</a><a href='#Jane'>x</a>`],
    [
      "a file address",
      `<a href='${ORIGIN}/pluginfile.php/987654/mod_resource/content/1/Bachelor%20Jane/Miller.pdf'>x</a>`,
    ],
    ["another website", "<a href='https://miller.example.com/jane.miller?name=Miller'>x</a>"],
    ["a personal path", `<a href='${ORIGIN}/people/jane.miller/'>x</a>`],
    ["a hidden element", "<div hidden style='display:none; content: \"Miller\"'>Jane</div>"],
    ["a new kind of element", "<jane-card person='Jane Miller'>Miller</jane-card>"],
    ["messages", "<div data-region='message-drawer'><b>Jane Miller</b></div>"],
  ])("contains no personal data from %s", (_place, body) => {
    const { content } = createSkeleton(body)
    const contentWithoutTagNames = content.replace(/<\/?[a-z-]+/g, "")

    for (const personalData of PERSONAL_DATA) {
      expect(contentWithoutTagNames).not.toContain(personalData)
    }
  })

  it("contains no text of the head", () => {
    const { content } = createSkeleton("", {
      head: "<title>Course: Jane Miller</title><meta name='author' content='Jane Miller'>",
    })

    expect(content).toContain("<title>w1: w2 w3</title>")
    expect(content).not.toContain("Miller")
  })

  it("keeps what the parser needs", () => {
    const { page, url } = createSkeleton(`
      <div id="region-main"><ul>
        <li id="section-3" data-id="98765" aria-labelledby="sectionid-98765-title">
          <h3 id="sectionid-98765-title" class="sectionname">Week 1</h3>
          <ul><li id="module-48213" class="activity resource modtype_resource">
            <a href="${ORIGIN}/mod/resource/view.php?id=48213">
              <img class="activityicon" src="${ORIGIN}/theme/image.php/boost/core/1700/f/pdf-24">
              <span class="instancename">Week 1 "slides"<span class="accesshide"> File</span></span>
            </a>
          </li></ul>
        </li>
      </ul></div>`)

    const section = page.querySelector("#region-main #section-3")!
    const module = section.querySelector("li.modtype_resource")!
    const moduleId = module.id.replace("module-", "")

    expect(url).toMatch(/^https:\/\/moodle\.example\.edu\/course\/view\.php\?id=1\d{5}$/)
    expect(page.body.className).toBe(`format-topics course-${new URL(url).searchParams.get("id")}`)
    expect(page.getElementById(section.getAttribute("aria-labelledby")!)?.textContent).toBe("w1 w2")
    expect(module.querySelector("a")?.getAttribute("href")).toBe(
      `${ORIGIN}/mod/resource/view.php?id=${moduleId}`
    )
    expect(module.querySelector(".instancename")?.firstChild?.textContent).toBe('w1 w2 "w3"')
    expect(module.querySelector("img")?.getAttribute("src")).toContain("/f/pdf-24")
  })

  it("keeps the folders and the type of a file", () => {
    const { page } = createSkeleton(
      `<a href="${ORIGIN}/pluginfile.php/123/mod_folder/content/0/Unit%20A/Notes.pdf?forcedownload=1">x</a>`
    )

    expect(page.querySelector("a")?.getAttribute("href")).toBe(
      `${ORIGIN}/pluginfile.php/100002/mod_folder/content/0/w1%20w2/w3.pdf?forcedownload=1`
    )
  })

  it("recognises links to the same Moodle under another address", () => {
    const { page } = createSkeleton(
      `<a href="https://old.example.edu/mod/resource/view.php?id=5">x</a>`
    )

    expect(page.querySelector("a")?.getAttribute("href")).toBe(
      "https://external.invalid/mod/resource/view.php?id=5"
    )
  })

  it("keeps what tells the version of Moodle", () => {
    const config = {
      wwwroot: ORIGIN,
      homeurl: {},
      sesskey: "secretkey",
      themerev: "1700000000",
      theme: "boost",
      siteId: 1,
      apibase: `${ORIGIN}/r.php/api`,
      contextid: 987654,
      courseId: 4711,
      userId: 555666,
      fullname: "Jane Miller",
    }
    const head = `<script>M.cfg = ${JSON.stringify(config)};</script>`
    const menu = '<div class="usermenu"><a data-bs-toggle="dropdown">Jane</a></div>'

    const { page, content } = createSkeleton(menu, { head })

    expect(getMoodleDiagnostics(page)).toEqual({
      moodleGeneration: "5.0+",
      moodleTheme: "boost",
      courseFormat: "topics",
    })
    expect(content).not.toMatch(/secretkey|987654|555666|Miller/)
  })

  it("does not change the page", () => {
    const { document } = parseHTML("<html><head></head><body><p id='a'>Jane</p></body></html>")
    const before = document.toString()

    createPageSkeleton(document, PAGE_URL)

    expect(document.toString()).toBe(before)
  })
})
