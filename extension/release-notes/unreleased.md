# Unreleased

## Added

- **Search for files by type.** Type `type:pdf` into the search of the Detailed selection to list all PDF files of a course, even when their names have no extension. Moodle Buddy reads the type from the icon that Moodle shows next to each file. Combine it with a name (`type:pdf lecture`) or list several types (`type:pdf,pptx`), then tick "All" to download exactly those files. It knows PDFs, documents, presentations, spreadsheets, archives, videos, audio, images and more. The question mark next to the search field opens a guide with the full list. A search without `type:` works as before. On Moodle 4.0, where every file has the same icon, only files with an extension in their name are found by type. ([#63](https://github.com/marcelreppi/moodle-buddy/issues/63))
- The detailed selection shows an icon for the type of every file. Hover over it to see the type and how to search for it.
- Moodle Buddy now works on the page of a folder. Open a folder in Moodle to see its files, pick single files, download them into a folder of the same name with their subfolders, and see which files were added since your last visit. When you download all files of the folder, they are saved as the one ZIP file Moodle offers, the same way as from the course page, and Moodle Buddy says so before you start. If ZIP downloads for folders are switched off or Moodle does not offer the folder as a ZIP file, the files are saved one by one. ([#90](https://github.com/marcelreppi/moodle-buddy/issues/90))

## Fixed

- "All", "Files" and "Folders" in the detailed selection now select only the files that are listed. After a search they also selected files that the search had hidden, so more was downloaded than shown.
- A click in the detailed selection now selects the file even when the mouse moves a little during the click.
- Moodle Buddy now labels a replacement file as updated when it has the same unique name in the same section and folder. A file, folder or activity that disappears and returns at the same address is shown as reappeared instead of new. ([#70](https://github.com/marcelreppi/moodle-buddy/issues/70))

- A folder that is downloaded file by file from the course page now keeps its subfolders. Before, all its files were saved into one folder, so two files of the same name in different subfolders collided. This applies when ZIP downloads for folders are switched off or Moodle does not offer the folder as a ZIP file. ([#90](https://github.com/marcelreppi/moodle-buddy/issues/90))
- Fixed a bug that saved web pages as files when downloading course materials. For example, a YouTube link could create a file named `watch`. Moodle Buddy now skips web pages and still downloads files such as PDFs from direct links. ([#64](https://github.com/marcelreppi/moodle-buddy/issues/64))
- Fixed a bug that left out the last modified date in the file name the first time a file was downloaded. This happened on Moodle sites that only reveal the date while the file is being downloaded. ([#18](https://github.com/marcelreppi/moodle-buddy/issues/18))
- Fixed wrong section names on Moodle 4.4 pages that show a single section. Files and activities were listed and saved under the course name instead of the title of their section. ([#71](https://github.com/marcelreppi/moodle-buddy/issues/71))
