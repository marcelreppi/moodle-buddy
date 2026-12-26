import { isFolderFileURL } from "@shared/folderPage"
import { parseActivityNameFromPage } from "@shared/parser"
import ActivityPage from "./ActivityPage"

export default class FolderPage extends ActivityPage {
  override readonly pageType = "folder"
  private isArchiveListed = false

  protected override isFileOfListedArchive(href: string): boolean {
    return this.isArchiveListed && isFolderFileURL(href)
  }

  protected override async addItemsOfPage(mainHTML: HTMLElement): Promise<void> {
    const folderName = parseActivityNameFromPage(this.HTMLDocument)
    const archiveURL = this.getFolderArchiveURL(mainHTML)
    this.isArchiveListed = archiveURL !== undefined
    if (archiveURL !== undefined) {
      await this.addFolderResource(mainHTML, { href: archiveURL, name: folderName, isInline: true })
    }

    // The files of the description are not in the ZIP file
    await this.addFolderFiles(mainHTML, folderName)
    await this.addFolderFiles(mainHTML, folderName, "media")
  }
}
