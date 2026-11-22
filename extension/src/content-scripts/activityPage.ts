import { ExtensionStorage } from "types"
import { checkForMoodle, parseCourseLink } from "@shared/parser"

import CourseActivity from "../models/CourseActivity"
import { initMoodlePage } from "./shared"

async function initActivityPage() {
  const { options } = (await chrome.storage.local.get("options")) as ExtensionStorage
  const activityLink = parseCourseLink(location.href)
  const activity = new CourseActivity(activityLink, document, options)

  initMoodlePage(activity, "activity")
}

const isMoodlePage = checkForMoodle()

if (isMoodlePage) {
  initActivityPage()
}
