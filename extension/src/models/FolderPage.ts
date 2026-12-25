import { parseActivityNameFromPage } from "@shared/parser"
import ActivityPage from "./ActivityPage"

export default class FolderPage extends ActivityPage {
  override readonly pageType = "folder"

  protected override async addItemsOfPage(mainHTML: HTMLElement): Promise<void> {
    const folderName = parseActivityNameFromPage(this.HTMLDocument)
    await this.addFolderFiles(mainHTML, folderName)
    await this.addFolderFiles(mainHTML, folderName, "media")
  }
}
