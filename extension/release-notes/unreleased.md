# Unreleased

## Fixed

- Moodle Buddy now labels a replacement file as updated when it has the same unique name in the same section and folder. Files that briefly disappear and return at the same address stay seen. ([#70](https://github.com/marcelreppi/moodle-buddy/issues/70))

- Fixed a bug that saved web pages as files when downloading course materials. For example, a YouTube link could create a file named `watch`. Moodle Buddy now skips web pages and still downloads files such as PDFs from direct links. ([#64](https://github.com/marcelreppi/moodle-buddy/issues/64))
