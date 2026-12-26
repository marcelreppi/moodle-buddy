import { isFolderFileURL } from "@shared/folderPage"
import { parseActivityNameFromPage } from "@shared/parser"
import ActivityPage from "./ActivityPage"

export default class FolderPage extends ActivityPage {
  override readonly pageType = "folder"
  private folderArchiveURL?: string

  // The files of the description are not in the ZIP file
  protected override getFolderArchiveURLOfFile(
    node: HTMLElement,
    href: string
  ): string | undefined {
    return isFolderFileURL(href) ? this.folderArchiveURL : undefined
  }

  protected override async addItemsOfPage(mainHTML: HTMLElement): Promise<void> {
    const folderName = parseActivityNameFromPage(this.HTMLDocument)
    this.folderArchiveURL = this.getFolderArchiveURL(mainHTML)

    await this.addFolderFiles(mainHTML, folderName)
    await this.addFolderFiles(mainHTML, folderName, "media")
  }
}
