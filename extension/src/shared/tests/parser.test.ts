import { parseHTML } from "linkedom"
import { describe, expect, it } from "vitest"

import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import {
  getFileIconName,
  getModuleKey,
  parseActivityNameFromNode,
  parseActivityNameFromPage,
  parseCourseId,
  parseCourseLinkFromPage,
  parseCourseNameFromCoursePage,
  parseCourseNameFromNavBar,
  parseCourseShortcut,
  parseCourseShortcutFromNavBar,
  parseFileNameFromNode,
  parseFileNameFromPluginFileURL,
  parsePageLink,
  parseSectionName,
  parseSectionNumber,
} from "@shared/parser"

describe("parseFileNameFromNode", () => {
  function createNode(html: string): HTMLElement {
    return parseHTML(`<html><body>${html}</body></html>`).document.querySelector(
      "li"
    ) as unknown as HTMLElement
  }

  it("reads the name of a folder that is shown inline without a file picker tree", () => {
    const node = createNode(`
      <li id="module-13" class="activity folder modtype_folder">
        <div class="activity-item" data-activityname="Inline handouts">
          <label>Select activity Inline handouts</label>
          <button>Download folder</button>
          <ul class="foldertree"><li><p>Inline handouts</p><ul><li><p><a href="#">a.pdf</a></p></li></ul></li></ul>
        </div>
      </li>
    `)

    expect(parseFileNameFromNode(node)).toBe("Inline handouts")
  })

  it("prefers the instance name over the activity card attribute", () => {
    const node = createNode(`
      <li id="module-7" class="activity resource modtype_resource">
        <div class="activity-item" data-activityname="Card name">
          <a href="#"><span class="instancename">Lecture slides<span class="accesshide"> File</span></span></a>
        </div>
      </li>
    `)

    expect(parseFileNameFromNode(node)).toBe("Lecture slides")
  })
})

describe("parseFileNameFromPluginFileURL", () => {
  const folder = "https://moodle.example.edu/pluginfile.php/1/mod_label/intro"

  it("decodes the name of the file", () => {
    expect(parseFileNameFromPluginFileURL(`${folder}/%C3%9Cbung%201.pdf?forcedownload=1`)).toBe(
      "Übung 1.pdf"
    )
  })

  it("keeps a name that cannot be decoded", () => {
    expect(parseFileNameFromPluginFileURL(`${folder}/50%.pdf`)).toBe("50%.pdf")
    expect(parseFileNameFromPluginFileURL(`${folder}/%DCbung.pdf`)).toBe("%DCbung.pdf")
    expect(parseFileNameFromPluginFileURL(`${folder}/%DCbung%231.pdf`)).toBe("%DCbung%231.pdf")
  })
})

describe("parsePageLink", () => {
  it("drops anchors and parameters that do not identify the page", () => {
    const base = "https://moodle.example.edu/course/view.php?id=42&section=3"

    expect(parsePageLink(`${base}#module-345`)).toBe(base)
    expect(parsePageLink(`${base}&notifyeditingon=1`)).toBe(base)
    expect(parsePageLink("https://moodle.example.edu/course/view.php?section=3&id=42")).toBe(base)
  })

  it("gives every visit to an activity the same link", () => {
    const base = "https://moodle.example.edu/mod/assign/view.php?id=7"

    expect(parsePageLink(base)).toBe(base)
    expect(parsePageLink(`${base}&action=view#intro`)).toBe(base)
  })

  it("keeps different sections apart", () => {
    expect(parsePageLink("https://moodle.example.edu/course/section.php?id=12")).not.toBe(
      parsePageLink("https://moodle.example.edu/course/section.php?id=13")
    )
    expect(parsePageLink("https://moodle.example.edu/course/view.php?id=42&sectionid=5")).toBe(
      "https://moodle.example.edu/course/view.php?id=42&sectionid=5"
    )
  })

  it("keeps pages without an id apart", () => {
    const discussion = "https://moodle.example.edu/mod/forum/discuss.php?d=5"
    const review = "https://moodle.example.edu/mod/quiz/review.php?attempt=9&cmid=7"

    expect(parsePageLink(`${discussion}#p12`)).toBe(discussion)
    expect(parsePageLink(review)).toBe(review)
  })

  it("keeps the chapters of a book, the pages of a lesson and the records of a database apart", () => {
    const chapter = "https://moodle.example.edu/mod/book/view.php?id=7&chapterid=3"
    const lessonPage = "https://moodle.example.edu/mod/lesson/view.php?id=8&pageid=4"

    expect(parsePageLink(`${chapter}&forceview=1`)).toBe(chapter)
    expect(parsePageLink(lessonPage)).toBe(lessonPage)

    const record = "https://moodle.example.edu/mod/data/view.php?id=5&rid=9"
    expect(parsePageLink(record)).toBe(record)
  })

  it("returns input that is not a URL unchanged", () => {
    expect(parsePageLink("not a url")).toBe("not a url")
  })
})

describe("getFileIconName", () => {
  const image = "https://moodle.example.edu/theme/image.php"

  it("recognises the icons Moodle shows for file types", () => {
    expect(getFileIconName(`${image}/boost/core/1700000000/f/pdf?filtericon=1`)).toBe("pdf")
    expect(getFileIconName(`${image}/_s/classic/core/1700000000/f/powerpoint-24`)).toBe(
      "powerpoint-24"
    )
    expect(getFileIconName(`${image}?theme=boost&component=core&rev=1&image=f%2Fvideo`)).toBe(
      "video"
    )
    expect(getFileIconName(`${image}?theme=boost&component=core&image=f/archive&rev=1`)).toBe(
      "archive"
    )
  })

  it("rejects activity icons and missing icons", () => {
    expect(getFileIconName(`${image}/boost/url/1700000000/monologo?filtericon=1`)).toBeUndefined()
    expect(getFileIconName(`${image}/boost/url/1700000000/icon`)).toBeUndefined()
    expect(
      getFileIconName(`${image}?theme=boost&component=url&rev=1&image=monologo`)
    ).toBeUndefined()
    expect(getFileIconName(`${image}/boost/format_tiles/1700000000/play`)).toBeUndefined()
    expect(getFileIconName("https://moodle.example.edu/pix/f/")).toBeUndefined()
    expect(getFileIconName("")).toBeUndefined()
    expect(getFileIconName(null)).toBeUndefined()
    expect(getFileIconName(undefined)).toBeUndefined()
  })
})

describe("custom selectors", () => {
  // What users have typed into the selector options instead of a CSS selector
  const invalidSelectors = [
    "Physics 1 (2026)",
    "https://moodle.example.edu/course/view.php?id=42",
    "C:\\Users\\me\\Documents\\notes.pdf",
  ]

  function createDocument(): Document {
    return parseHTML(`
      <html><body>
        <nav id="page-navbar"><ol>
          <li><a href="https://moodle.example.edu/course/view.php?id=42" title="Physics 1">PHY1</a></li>
        </ol></nav>
        <div class="page-header-headings"><h1>Physics 1</h1></div>
        <a aria-current="page">PHY1</a>
        <p class="custom-name">Custom name</p>
        <main id="region-main">
          <li id="section-1" aria-label="Week 1">
            <h4 class="custom-section">Custom section</h4>
            <a id="file" href="https://moodle.example.edu/mod/resource/view.php?id=1">Notes</a>
          </li>
        </main>
      </body></html>
    `).document as unknown as Document
  }

  it("uses a valid custom selector", () => {
    const document = createDocument()
    const options = {
      ...defaultExtensionOptions,
      customSelectorCourseName: ".custom-name",
      customSelectorCourseShortcut: ".custom-name",
      customSelectorSectionElement: "li",
      customSelectorSectionName: ".custom-section",
    }
    const file = document.getElementById("file") as HTMLElement

    expect(parseCourseNameFromCoursePage(document, options)).toBe("Custom name")
    expect(parseCourseShortcut(document, options)).toBe("Custom name")
    expect(parseSectionName(file, document, options)).toBe("Custom section")
  })

  it.each(invalidSelectors)(
    "falls back to the defaults for the invalid selector %s",
    (selector) => {
      const document = createDocument()
      const options = {
        ...defaultExtensionOptions,
        customSelectorCourseName: selector,
        customSelectorCourseShortcut: selector,
        customSelectorSectionElement: selector,
        customSelectorSectionName: selector,
      }
      const file = document.getElementById("file") as HTMLElement

      expect(parseCourseNameFromCoursePage(document, options)).toBe("Physics 1")
      expect(parseCourseShortcut(document, options)).toBe("PHY1")
      expect(parseCourseNameFromNavBar(document, options)).toBe("Physics 1")
      expect(parseCourseShortcutFromNavBar(document, options)).toBe("PHY1")
      expect(parseSectionName(file, document, options)).toBe("Week 1")
    }
  )
})

describe("course name and short name from the breadcrumb", () => {
  function createDocument(items: string): Document {
    return parseHTML(`
      <html><body>
        <div id="page-navbar"><nav><ol class="breadcrumb">${items}</ol></nav></div>
        <div id="region-main"></div>
      </body></html>
    `).document as unknown as Document
  }

  const read = (document: Document) => [
    parseCourseNameFromNavBar(document, defaultExtensionOptions),
    parseCourseShortcutFromNavBar(document, defaultExtensionOptions),
  ]

  it("reads a trail that starts at the course", () => {
    // Boost since Moodle 4.0
    const document = createDocument(`
      <li class="breadcrumb-item">
        <a href="https://moodle.example.edu/course/view.php?id=2#section-3" title="Physics 1">PHY1</a>
      </li>
      <li class="breadcrumb-item"><span>Course information</span></li>
    `)

    expect(read(document)).toEqual(["Physics 1", "PHY1"])
  })

  it("finds the course in a trail that starts at the dashboard", () => {
    // Classic, and Boost before Moodle 4.0
    const document = createDocument(`
      <li class="breadcrumb-item"><a href="https://moodle.example.edu/my/">Dashboard</a></li>
      <li class="breadcrumb-item">My courses</li>
      <li class="breadcrumb-item">
        <a href="https://moodle.example.edu/course/view.php?id=2" title="Physics 1"> PHY1 </a>
      </li>
      <li class="breadcrumb-item">
        <a href="https://moodle.example.edu/course/view.php?id=2#section-3">Week 3</a>
      </li>
      <li class="breadcrumb-item">
        <a href="https://moodle.example.edu/mod/page/view.php?id=16" aria-current="page" title="Page">
          Course information
        </a>
      </li>
    `)

    expect(read(document)).toEqual(["Physics 1", "PHY1"])
  })

  it("reads the course page of a theme that shows the course only in the breadcrumb", () => {
    const document = createDocument(`
      <li><a href="https://moodle.example.edu/course/index.php?categoryid=2">Science</a></li>
      <li><a href="https://moodle.example.edu/course/view.php?id=2">PHY1</a></li>
    `)

    expect(parseCourseNameFromCoursePage(document, defaultExtensionOptions)).toBe("PHY1")
    expect(parseCourseShortcut(document, defaultExtensionOptions)).toBe("PHY1")
  })

  it("does not take a category for the course", () => {
    const document = createDocument(`
      <li class="breadcrumb-item"><a href="https://moodle.example.edu/my/">Dashboard</a></li>
      <li class="breadcrumb-item">
        <a href="https://moodle.example.edu/course/index.php?categoryid=2">Science</a>
      </li>
      <li class="breadcrumb-item">
        <a href="https://moodle.example.edu/course/view.php?id=2" title="Physics 1">PHY1</a>
      </li>
    `)

    expect(read(document)).toEqual(["Physics 1", "PHY1"])
  })

  it("does not take a category or the dashboard for the course", () => {
    const document = createDocument(`
      <li><a href="https://moodle.example.edu/course/index.php?categoryid=3">Physics</a></li>
      <li><span data-section-name-for="12">Week 3</span></li>
    `)

    expect(read(document)).toEqual(["Unknown Course", "Unknown Shortcut"])
  })

  it("keeps reading the first item of a trail without a link to the course", () => {
    const document = createDocument(`
      <li><a title="Physics 1">PHY1</a></li>
      <li><a href="https://moodle.example.edu/mod/page/view.php?id=16">Course information</a></li>
    `)

    expect(read(document)).toEqual(["Physics 1", "PHY1"])
  })
})

describe("parseSectionName", () => {
  function sectionName(sectionAttributes: string): string {
    const { document } = parseHTML(`
      <html><body><div id="region-main">
        <li id="section-1" ${sectionAttributes}>
          <a id="file" href="https://moodle.example.edu/mod/resource/view.php?id=1">Notes</a>
        </li>
      </div></body></html>
    `)
    return parseSectionName(
      document.getElementById("file") as unknown as HTMLElement,
      document as unknown as Document,
      defaultExtensionOptions
    )
  }

  it("reads the label of a section", () => {
    expect(sectionName('aria-label="Files &amp; Documents"')).toBe("Files & Documents")
  })

  it("reads a label that Moodle 3 escaped twice", () => {
    expect(sectionName('aria-label="Files &amp;amp; Documents"')).toBe("Files & Documents")
    expect(
      sectionName('aria-label="1 &amp;lt; 2 &amp;gt; 0, &amp;quot;Q&amp;amp;A&amp;quot;"')
    ).toBe('1 < 2 > 0, "Q&A"')
    expect(sectionName('aria-label="Today&amp;#039;s files"')).toBe("Today's files")
  })

  it("keeps naming a section without a heading of its own after the first heading inside it", () => {
    // Seen in courses in the tiles format with subsections. The name is not the one Moodle
    // shows, but the page does not print the real one, and "Unknown Section" would be worse.
    const { document } = parseHTML(`
      <html><body><div id="region-main">
        <li id="section-zero-container" data-sectionname="General">
          <a id="file" href="https://moodle.example.edu/mod/resource/view.php?id=1">Notes</a>
          <ul>
            <li id="module-2" class="activity subsection modtype_subsection">
              <ul>
                <li id="section-4" class="section delegated-section" data-sectionname="Lab 1">
                  <h3 class="sectionname">Lab 1</h3>
                </li>
              </ul>
            </li>
          </ul>
        </li>
      </div></body></html>
    `)

    expect(
      parseSectionName(
        document.getElementById("file") as unknown as HTMLElement,
        document as unknown as Document,
        defaultExtensionOptions
      )
    ).toBe("Lab 1")
  })
})

describe("parseActivityNameFromNode", () => {
  function activity(instanceName: string): HTMLElement {
    const { document } = parseHTML(`
      <html><body>
        <li id="module-1" class="activity modtype_url">
          <a href="https://moodle.example.edu/mod/url/view.php?id=1">${instanceName}</a>
        </li>
      </body></html>
    `)
    return document.querySelector("li") as unknown as HTMLElement
  }

  it("reads the name without the hidden activity type", () => {
    const node = activity(
      '<span class="instancename">Reading list<span class="accesshide"> URL</span></span>'
    )

    expect(parseActivityNameFromNode(node)).toBe("Reading list")
  })

  it("reads a name that starts with an empty text node", () => {
    const node = activity(
      '<span class="instancename"> <!-- --> <!-- -->Reading list<span class="accesshide"> URL</span></span>'
    )

    expect(parseActivityNameFromNode(node)).toBe("Reading list")
  })

  it("reads a name that is wrapped in an element", () => {
    const node = activity(
      '<span class="instancename">\n<span lang="en">Reading list</span><span class="accesshide"> URL</span></span>'
    )

    expect(parseActivityNameFromNode(node)).toBe("Reading list")
  })

  it("reports an activity without a name as unknown", () => {
    expect(parseActivityNameFromNode(activity('<span class="instancename"></span>'))).toBe(
      "Unknown Activity"
    )
    expect(parseActivityNameFromNode(activity("Reading list"))).toBe("Unknown Activity")
  })
})

describe("parseSectionNumber", () => {
  function nodeIn(html: string): HTMLElement {
    const { document } = parseHTML(`<html><body>${html}</body></html>`)
    return document.querySelector("a") as unknown as HTMLElement
  }

  it("reads the number from the id of the section element", () => {
    expect(parseSectionNumber(nodeIn('<ul><li id="section-0"><a></a></li></ul>'))).toBe(0)
    expect(
      parseSectionNumber(nodeIn('<ul><li id="section-12"><ul><li><a></a></li></ul></li></ul>'))
    ).toBe(12)
  })

  it("takes the innermost section, which is the subsection an item is in", () => {
    expect(
      parseSectionNumber(
        nodeIn('<ul><li id="section-7"><ul><li id="section-8"><a></a></li></ul></li></ul>')
      )
    ).toBe(8)
  })

  it("is undefined where no section element states a number", () => {
    expect(parseSectionNumber(nodeIn("<div><a></a></div>"))).toBeUndefined()
    expect(parseSectionNumber(nodeIn('<div id="section-48231"><a></a></div>'))).toBeUndefined()
    expect(
      parseSectionNumber(nodeIn('<ul><li id="section-summary"><a></a></li></ul>'))
    ).toBeUndefined()
  })
})

describe("course of a page", () => {
  const base = "https://moodle.example.edu"

  function page(bodyClass: string, body = ""): Document {
    return parseHTML(`<html><body class="${bodyClass}">${body}</body></html>`)
      .document as unknown as Document
  }

  describe("parseCourseId", () => {
    it("reads the id from the class of the body element", () => {
      expect(parseCourseId(page("format-topics path-mod course-42 context-7 cmid-8"))).toBe("42")
    })

    it("reads the id from the script configuration", () => {
      const document = page("", '<script>M.cfg = {"courseId":42,"sesskey":"abc"};</script>')
      expect(parseCourseId(document)).toBe("42")
    })

    it("does not take the site for a course", () => {
      expect(parseCourseId(page("course-1"))).toBeUndefined()
      expect(parseCourseId(page("pagelayout-course"))).toBeUndefined()
    })
  })

  describe("parseCourseLinkFromPage", () => {
    it("is the course page without the section for course/view.php", () => {
      expect(parseCourseLinkFromPage(page(""), `${base}/course/view.php?id=42&section=3`)).toBe(
        `${base}/course/view.php?id=42`
      )
    })

    it("is built from the course id for section and activity pages", () => {
      expect(parseCourseLinkFromPage(page("course-42"), `${base}/course/section.php?id=12`)).toBe(
        `${base}/course/view.php?id=42`
      )
      expect(parseCourseLinkFromPage(page("course-42"), `${base}/mod/assign/view.php?id=8`)).toBe(
        `${base}/course/view.php?id=42`
      )
    })

    it("keeps the folder Moodle is installed in", () => {
      expect(
        parseCourseLinkFromPage(page("course-42"), `${base}/mymoodle/mod/assign/view.php?id=8`)
      ).toBe(`${base}/mymoodle/course/view.php?id=42`)
    })

    it("falls back to the breadcrumb that links to the course", () => {
      const document = page(
        "",
        `<div id="page-navbar"><ol>
          <li><a href="${base}/my/">Dashboard</a></li>
          <li><a href="${base}/course/view.php?id=42#section-3">MF-101</a></li>
        </ol></div>`
      )

      expect(parseCourseLinkFromPage(document, `${base}/mod/assign/view.php?id=8`)).toBe(
        `${base}/course/view.php?id=42`
      )
    })

    it("falls back to the breadcrumb that links to a section of the course", () => {
      const document = page(
        "",
        `<div id="page-navbar"><ol>
          <li><a href="${base}/course/view.php?id=42&amp;section=3">Week 3</a></li>
        </ol></div>`
      )

      expect(parseCourseLinkFromPage(document, `${base}/mod/assign/view.php?id=8`)).toBe(
        `${base}/course/view.php?id=42`
      )
    })

    it("does not fetch a course from a different site", () => {
      const document = page(
        "",
        '<div id="page-navbar"><li><a href="https://other.example/course/view.php?id=42">Other</a></li></div>'
      )
      expect(parseCourseLinkFromPage(document, `${base}/mod/assign/view.php?id=8`)).toBeUndefined()
    })

    it("is undefined when the page does not reveal its course", () => {
      expect(parseCourseLinkFromPage(page(""), `${base}/mod/assign/view.php?id=8`)).toBeUndefined()
      expect(parseCourseLinkFromPage(page("course-42"), "not a link")).toBeUndefined()
    })
  })

  describe("getModuleKey", () => {
    it("names a module by its type and id", () => {
      expect(getModuleKey(`${base}/mod/assign/view.php?id=8&action=view#top`)).toBe("assign:8")
      expect(getModuleKey(`${base}/mymoodle/mod/resource/view.php?id=7`)).toBe("resource:7")
    })

    it("is undefined for links that are not modules", () => {
      expect(getModuleKey(`${base}/pluginfile.php/1/mod_assign/intro/brief.pdf`)).toBeUndefined()
      expect(getModuleKey(`${base}/mod/assign/index.php`)).toBeUndefined()
      expect(getModuleKey("not a link")).toBeUndefined()
    })
  })
})

describe("parseActivityNameFromPage", () => {
  function pageOf(body: string): Document {
    return parseHTML(`<html><body>${body}</body></html>`).document as unknown as Document
  }

  it("reads the name from the activity header of Moodle 4.3 and later", () => {
    const document = pageOf(`
      <div class="page-header-headings"><h1>Lab materials (heading)</h1></div>
      <div id="region-main">
        <div data-region="activity-information" data-activityname=" Lab materials "></div>
        <h2>Another heading</h2>
      </div>
    `)
    expect(parseActivityNameFromPage(document)).toBe("Lab materials")
  })

  it("reads the heading of the main region, where the page heading is the course", () => {
    const document = pageOf(`
      <div class="page-header-headings"><h1>Marine Biology 101</h1></div>
      <div id="region-main"><div role="main"><h2> Lab materials </h2></div></div>
      <aside><h2>Blocks</h2></aside>
    `)
    expect(parseActivityNameFromPage(document)).toBe("Lab materials")
  })

  it("reads the page heading of the Boost theme in Moodle 4.0 to 4.2", () => {
    const document = pageOf(`
      <div class="page-header-headings"><h1>Lab materials</h1></div>
      <div id="region-main"><div role="main"></div></div>
    `)
    expect(parseActivityNameFromPage(document)).toBe("Lab materials")
  })

  it("does not take a heading in the description for the name", () => {
    const document = pageOf(`
      <div class="page-header-headings"><h1>Lab materials</h1></div>
      <div id="region-main">
        <div class="activity-description" id="intro"><h2>Read this first</h2></div>
      </div>
    `)
    expect(parseActivityNameFromPage(document)).toBe("Lab materials")
  })

  it("is empty for a page that does not name its activity", () => {
    expect(parseActivityNameFromPage(pageOf('<div id="region-main"></div>'))).toBe("")
  })
})
