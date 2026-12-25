# Unreleased

## Fixed

- Moodle Buddy now labels a replacement file as updated when it has the same unique name in the same section and folder. A file, folder or activity that disappears and returns at the same address is shown as reappeared instead of new. ([#70](https://github.com/marcelreppi/moodle-buddy/issues/70))

- Fixed a bug that saved web pages as files when downloading course materials. For example, a YouTube link could create a file named `watch`. Moodle Buddy now skips web pages and still downloads files such as PDFs from direct links. ([#64](https://github.com/marcelreppi/moodle-buddy/issues/64))
- Fixed a bug that left out the last modified date in the file name the first time a file was downloaded. This happened on Moodle sites that only reveal the date while the file is being downloaded. ([#18](https://github.com/marcelreppi/moodle-buddy/issues/18))
- Fixed wrong section names on Moodle 4.4 pages that show a single section. Files and activities were listed and saved under the course name instead of the title of their section. ([#71](https://github.com/marcelreppi/moodle-buddy/issues/71))

- The page that opens after an update now shows the release notes for the version you just installed.
