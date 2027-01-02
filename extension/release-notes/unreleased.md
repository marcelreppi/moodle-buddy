# Unreleased

## Added

- **Search for files by type.** Type `type:pdf` into the search of the Detailed selection to list all PDF files of a course, even when their names have no extension. Moodle Buddy reads the type from the icon that Moodle shows next to each file. Combine it with a name (`type:pdf lecture`) or list several types (`type:pdf,pptx`), then tick "All" to download exactly those files. It knows PDFs, documents, presentations, spreadsheets, archives, videos, audio, images and more. The question mark next to the search field opens a guide with the full list. A search without `type:` works as before. On Moodle 4.0, where every file has the same icon, only files with an extension in their name are found by type. ([#63](https://github.com/marcelreppi/moodle-buddy/issues/63))
- The detailed selection shows an icon for the type of every file. Hover over it to see the type and how to search for it.
- Moodle Buddy now works on the page of a folder. Open a folder in Moodle to see its files, pick single files, download them into a folder of the same name with their subfolders, and see which files were added since your last visit. When you download all files of the folder, they are saved as the one ZIP file Moodle offers, the same way as from the course page. If ZIP downloads for folders are switched off or Moodle does not offer the folder as a ZIP file, the files are saved one by one. ([#90](https://github.com/marcelreppi/moodle-buddy/issues/90))
- When files cannot be downloaded, the popup now lists them and gives the reason. It also tells you when you have to log in to Moodle again.

## Changed

- If you already include section numbers in file or folder names, downloads from the course page keep the old numbering. If you turn both options off and later turn either one back on, or enable numbering for the first time, Moodle Buddy counts the general section as 1 and includes empty sections in the count. You may see gaps in the numbers.
- In Firefox, Moodle Buddy now asks before sending usage data or error reports.

## Fixed

- Files that fail to download or are cancelled stay marked as new or updated so you can try again.
- In courses that use the Tiles format, a locked tile no longer prevents Moodle Buddy from listing files in the other tiles.
- On older Moodle sites and sites using the Classic theme, downloads from activity and section pages now use the course folder. If you previously found files under "Unknown Course" or the section title, look in the course folder for new downloads. Existing files stay where they are. File names that include the course shortcut now use the shortcut instead of "Dashboard".
- Moodle Buddy now recognizes course pages on sites where Moodle is installed in a folder such as `/mymoodle`. It used to mistake them for the dashboard.
- Fixed an error that kept Moodle Buddy from showing any files of a page when the address of a single file on it was written incorrectly, for example with a `%` that is not part of a character code.
- Emptying a number field in the options, such as "Maximum concurrent downloads", no longer stops all downloads.
- "All", "Files" and "Folders" in the detailed selection now select only the files that are listed. After a search they also selected files that the search had hidden, so more was downloaded than shown.
- The detailed selection now also lists updated files when you choose to download only new or updated resources. Before, it listed only the new ones.
- A click in the detailed selection now selects the file even when the mouse moves a little during the click.
- "Cancel" now also stops files that Moodle has not started to send yet. Before, they were still saved a moment later.
- Moodle Buddy now labels a replacement file as updated when it has the same unique name in the same section and folder. A file, folder or activity that disappears and returns at the same address is shown as reappeared instead of new. ([#70](https://github.com/marcelreppi/moodle-buddy/issues/70))
- A download of more than 100 files no longer says "Done!" while the last file is still being downloaded.
- A folder that is shown directly on the course page no longer lists its files twice. The popup lists the files of the folder and no longer the folder itself. When folders are downloaded as ZIP files and you download all files of the folder, they are saved as the one ZIP file Moodle offers and no longer a second time next to it. If you pick only some of them, they are saved one by one. Numbers in file names can shift for files that come after such a folder. ([#90](https://github.com/marcelreppi/moodle-buddy/issues/90))
- Moodle Buddy now finds all files of a folder whose subfolders are closed. On Moodle 5.1 and older the files in closed subfolders were missing when the folder was shown directly on the course page.
- Images in a folder are no longer listed twice when "Include embedded images" is switched on. The second entry was only the small preview that Moodle shows as the icon of the image.
- A folder that is downloaded file by file from the course page now keeps its subfolders. Before, all its files were saved into one folder, so two files of the same name in different subfolders collided. This applies when ZIP downloads for folders are switched off or Moodle does not offer the folder as a ZIP file. ([#90](https://github.com/marcelreppi/moodle-buddy/issues/90))
- Fixed a bug that could stop a download halfway. When a file took longer than about 30 seconds, the progress bar could get stuck and files that were still waiting were not downloaded.
- If your Moodle session expires during a download, Moodle Buddy now reports the download as failed instead of keeping the login page as your file.
- Fixed a bug that saved web pages as files when downloading course materials. For example, a YouTube link could create a file named `watch`. Moodle Buddy now skips web pages and still downloads files such as PDFs from direct links. ([#64](https://github.com/marcelreppi/moodle-buddy/issues/64))
- Fixed a bug that saved an image from the description of a file instead of the file itself. This happened with files that Moodle shows on their own page, such as videos, images and embedded documents.
- Fixed a bug that left out the last modified date in the file name the first time a file was downloaded. This happened on Moodle sites that only reveal the date while the file is being downloaded. ([#18](https://github.com/marcelreppi/moodle-buddy/issues/18))
- Fixed folders that went missing from a download without a word. When Moodle does not open a folder, for example because you have to log in again on the login page of your university, the popup now tells you.
- The popup no longer loads forever on pages where extensions cannot work, such as a new tab.
- Characters such as `(` or `c++` in the search of the detailed selection no longer break the popup.
- Fixed wrong section names on Moodle 4.4 pages that show a single section. Files and activities were listed and saved under the course name instead of the title of their section. ([#71](https://github.com/marcelreppi/moodle-buddy/issues/71))
- Moodle Buddy finds videos on video service pages again. "Cancel" now works while the videos are being downloaded, and the popup no longer says "Done!" before they are saved.
- When you start a download while another course is still downloading, the popup now shows only the progress of the course you are looking at. "Cancel" stops only the download of that course.
- Turning on "Detect updates for previously scanned files" no longer marks every file of your known courses as updated. Only files that change afterwards are shown as updated.
- Fixed downloads in Firefox from Moodle sites that do not use HTTPS. Most files of a course failed there.
- Moodle Buddy now tells you when it could not check your courses for updates in the background because you were logged out. The extension icon shows a yellow `!` and the popup explains what to do. The warning disappears on your next visit to Moodle after logging in. It does not appear on Moodle sites that send you to a login page on another website. If you do not want this hint, you can turn it off in the options. ([#62](https://github.com/marcelreppi/moodle-buddy/issues/62))
- Opening a course no longer replaces the number of updates of all your courses with the number of that one course. ([#155](https://github.com/marcelreppi/moodle-buddy/issues/155))
- Fixed files that could not be downloaded on Moodle sites that send their pages as a single line. This affected files that Moodle shows on their own page when another link stood before the file on that line.
- The popup now shows the error message instead of loading forever when scanning a page fails before you open the popup.
- Numbered file names for files embedded on a page now count them in order instead of repeating the same number, and courses in the Tiles format keep their sections in course order. Scanning a page with "Detect updates for previously scanned files" switched on is also faster.
- Files linked more than once on a course page are now listed in each section or folder where they appear, and selecting a duplicate link outside a folder no longer downloads unselected files from that folder's ZIP archive.
