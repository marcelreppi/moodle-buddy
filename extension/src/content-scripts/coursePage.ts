import { ExtensionStorage } from "types"
import { checkForMoodle, parseCourseLink } from "@shared/parser"

import Course from "../models/Course"
import CourseSection from "../models/CourseSection"
import { initMoodlePage } from "./shared"

// chrome.storage.local.clear()

async function initCoursePage() {
  const { options } = (await chrome.storage.local.get("options")) as ExtensionStorage
  const url = new URL(location.href)
  const isCourseSection =
    url.pathname.endsWith("/course/section.php") ||
    url.searchParams.has("section") ||
    url.searchParams.has("sectionid")
  const course = isCourseSection
    ? new CourseSection(location.href, document, options)
    : new Course(parseCourseLink(location.href), document, options)

  initMoodlePage(course, "course")
}

const isMoodlePage = checkForMoodle()

if (isMoodlePage) {
  initCoursePage()
}
