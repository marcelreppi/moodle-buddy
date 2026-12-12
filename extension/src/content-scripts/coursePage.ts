import { checkForMoodle, parseCourseLink, parsePageLink } from "@shared/parser"
import { loadOptions } from "@shared/options"

import CoursePage from "../models/CoursePage"
import SectionPage from "../models/SectionPage"
import { initMoodlePage } from "./shared"

// chrome.storage.local.clear()

async function initCoursePage() {
  const options = await loadOptions()
  const url = new URL(location.href)
  const isCourseSection =
    url.pathname.endsWith("/course/section.php") ||
    url.searchParams.has("section") ||
    url.searchParams.has("sectionid")
  const course = isCourseSection
    ? new SectionPage(parsePageLink(location.href), document, options)
    : new CoursePage(parseCourseLink(location.href), document, options)

  initMoodlePage(course, "course")
}

const isMoodlePage = checkForMoodle()

if (isMoodlePage) {
  initCoursePage()
}
