import { checkForMoodle, parsePageLink } from "@shared/parser"
import { loadOptions } from "@shared/options"

import { createActivityPage } from "../models/createActivityPage"
import { initMoodlePage } from "./shared"

async function initActivityPage() {
  const options = await loadOptions()
  const activityLink = parsePageLink(location.href)
  const activity = createActivityPage(activityLink, document, options)

  initMoodlePage(activity, "activity")
}

const isMoodlePage = checkForMoodle()

if (isMoodlePage) {
  initActivityPage()
}
