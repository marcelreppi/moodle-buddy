import { checkForMoodle, parsePageLink } from "@shared/parser"
import { loadOptions } from "@shared/options"

import FolderPage from "../models/FolderPage"
import { initMoodlePage } from "./shared"

async function initFolderPage() {
  const options = await loadOptions()
  const folderLink = parsePageLink(location.href)
  const folder = new FolderPage(folderLink, document, options)

  initMoodlePage(folder, "folder")
}

const isMoodlePage = checkForMoodle()

if (isMoodlePage) {
  initFolderPage()
}
