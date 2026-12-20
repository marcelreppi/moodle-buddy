import { parseSubfoldersFromFolderFileURL } from "@shared/folderPage"
import * as parser from "@shared/parser"
import ActivityPage from "./ActivityPage"

/**
 * The page of a folder (/mod/folder/view.php). Its files are the links to pluginfile.php, as
 * on every activity page. Older Moodle versions also link the previous and next activity of
 * the course inside the main region, and those must not be taken for files of the folder.
 */
class FolderPage extends ActivityPage {
  protected async addItemsOfPage(mainHTML: HTMLElement): Promise<void> {
    const folderName = parser.parseActivityNameFromPage(this.HTMLDocument)

    const fileNodes = Array.from(
      mainHTML.querySelectorAll<HTMLElement>(parser.getQuerySelector("pluginfile", this.options))
    )
    const mediaFileNodes = Array.from(
      mainHTML.querySelectorAll<HTMLElement>(parser.getQuerySelector("media", this.options))
    )

    // One after the other, so that the files are numbered in the order of the page
    for (const node of [...fileNodes, ...mediaFileNodes]) {
      const href = parser.parseURLFromNode(node, "pluginfile", this.options)
      await this.addPluginFile(node, folderName, parseSubfoldersFromFolderFileURL(href))
    }
  }
}

export default FolderPage
