import { BackgroundCourseScanMessage, BackgroundCourseScanResultMessage } from "@types"
import CoursePage from "../models/CoursePage"
import { COMMANDS } from "@shared/constants"
import { loadOptions } from "@shared/options"

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== COMMANDS.BG_COURSE_SCAN) return

  port.onMessage.addListener(async ({ href, html }: BackgroundCourseScanMessage) => {
    try {
      const document = new DOMParser().parseFromString(html, "text/html")
      const options = await loadOptions()
      const course = new CoursePage(href, document, options)
      await course.scan()

      port.postMessage({
        command: COMMANDS.BG_COURSE_SCAN_RESULT,
        nUpdates: course.getNumberOfUpdates(),
      } satisfies BackgroundCourseScanResultMessage)
    } finally {
      port.disconnect()
    }
  })
})
