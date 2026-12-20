import { isFolderPageAddress, isFolderPageBodyId } from "@shared/folderPage"
import { ExtensionOptions } from "types"
import ActivityPage from "./ActivityPage"
import FolderPage from "./FolderPage"

export function createActivityPage(
  link: string,
  document: Document,
  options: ExtensionOptions
): ActivityPage {
  const isFolderPage = isFolderPageBodyId(document.body?.id ?? "") || isFolderPageAddress(link)
  if (isFolderPage) {
    return new FolderPage(link, document, options)
  }
  return new ActivityPage(link, document, options)
}
