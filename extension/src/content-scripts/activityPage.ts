import { ExtensionStorage } from "types"
import { checkForMoodle, parseCourseLink } from "@shared/parser"

import ActivityPage from "../models/ActivityPage"
import { initMoodlePage } from "./shared"

async function initActivityPage() {
  const { options } = (await chrome.storage.local.get("options")) as ExtensionStorage
  const activityLink = parseCourseLink(location.href)
  const activity = new ActivityPage(activityLink, document, options)

  initMoodlePage(activity, "activity")
}

const isMoodlePage = checkForMoodle()

if (isMoodlePage) {
  initActivityPage()
}
