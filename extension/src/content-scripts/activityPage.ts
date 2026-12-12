import { checkForMoodle, parsePageLink } from "@shared/parser"
import { loadOptions } from "@shared/options"

import ActivityPage from "../models/ActivityPage"
import { initMoodlePage } from "./shared"

async function initActivityPage() {
  const options = await loadOptions()
  const activityLink = parsePageLink(location.href)
  const activity = new ActivityPage(activityLink, document, options)

  initMoodlePage(activity, "activity")
}

const isMoodlePage = checkForMoodle()

if (isMoodlePage) {
  initActivityPage()
}
