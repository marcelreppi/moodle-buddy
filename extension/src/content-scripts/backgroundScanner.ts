import { BackgroundCourseScanMessage, BackgroundCourseScanResultMessage, Message } from "@types"
import CoursePage from "../models/CoursePage"
import { COMMANDS } from "@shared/constants"
import { loadOptions } from "@shared/options"

chrome.runtime.onMessage.addListener(async (message: Message) => {
  const { command } = message

  if (command === COMMANDS.BG_COURSE_SCAN) {
    const { href, html } = message as BackgroundCourseScanMessage
    const document = new DOMParser().parseFromString(html, "text/html")
    const options = await loadOptions()
    const course = new CoursePage(href, document, options)
    await course.scan()

    chrome.runtime.sendMessage({
      command: COMMANDS.BG_COURSE_SCAN_RESULT,
      href,
      nUpdates: course.getNumberOfUpdates(),
    } satisfies BackgroundCourseScanResultMessage)
  }
})
