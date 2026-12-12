# End-to-end tests

These tests load the built extension into Chromium and use it like a student would: they open
Moodle pages, open the popup, click "Download" and look at the files that arrive in the download
directory. They cover what the unit tests cannot see: content script injection, page detection,
the messages between content scripts, service worker and popup, the popup itself, the options
page and real downloads.

No real Moodle is involved and nothing leaves the machine.

## Running

All commands run in the `extension` directory.

```bash
npx playwright install chromium   # once
npm run test:e2e                  # build the test build, then run all tests
```

While working on tests you can skip the build and pick tests:

```bash
npm run test:e2e:run                        # reuse the existing test build
npm run test:e2e:run -- download            # one file
npm run test:e2e:run -- -g "new resource"   # by title
npm run test:e2e:run -- --headed            # watch the browser
npx playwright show-trace e2e/test-results/<test>/trace.zip   # inspect a failed test
npm run lint:e2e                            # type check the tests
```

A run takes a few minutes. Two tests run in parallel, each in its own browser with a fresh
profile, so tests do not depend on each other.

## How it works

**Test build.** `npm run build:test` writes a production build for Chrome to `build-e2e`. It differs
from the store build in one thing: it reads `.env.e2e` instead of `.env`. That file is part of the
repository and sets the backend URL to `http://backend.moodlebuddy.test`, so nothing the extension
sends can reach the real backend. The tests refuse to start if `build-e2e` is missing, is not a
test build or contains the URL from `.env`.

**Fake Moodle.** Every test starts a small HTTP server (`support/fakeMoodle.ts`) and a Chromium
whose host resolver maps every host name to that server. The server plays three roles, told apart
by host name:

- `moodle.test` is the Moodle site. It serves the saved pages of the fixture directory and
  generic file endpoints with dummy files: `pluginfile.php`, the redirect behind
  `mod/resource/view.php`, the ZIP of `mod/folder/download_folder.php`, redirects of
  `mod/url/view.php` and a login page for the logged-out state.
- `external.test` is any website outside of Moodle, for example the target of a URL activity.
- `backend.moodlebuddy.test` records what the extension sends to its backend.

A request to any other host name fails the test. HTTPS requests cannot succeed at all, because
the server only speaks HTTP.

A real server is used instead of Playwright's request interception because interception does not
see downloads started through `chrome.downloads` and cannot answer `fetch` with a redirect, and
the extension relies on both.

**Downloads.** Playwright normally stores downloads under random names. The tests switch that off
and let Chrome save files the way it does for a user, so the download directory of a test contains
exactly the folders and file names the extension asked for. Every dummy file contains the URL it
was served from, which lets tests check that a file name belongs to the right content.

**Popup.** The popup cannot be opened from the toolbar by automation. The tests open
`popup/index.html?tabId=<id>` in a tab instead; the `tabId` parameter tells the popup which tab to
work on (without it the popup uses the active tab, as always). Everything else is the real popup.

**Messages and storage.** One page of the extension stays open in every test. Through it the
tests read `chrome.storage`, the text on the extension icon and every message that content
scripts and service worker broadcast (`extension.messages()`), without any hook in the extension.

## Fixtures

`fixtures/moodle` is a small Moodle site with synthetic content only. The pages are written by
hand and follow the markup of the Boost theme in current Moodle versions, checked against Moodle's
public demo site.

`site.json` describes the site:

```json
{
  "origin": "https://moodle.example.edu",
  "pages": [{ "path": "/course/view.php?id=101", "file": "course-101.html", "type": "course" }],
  "resources": { "1002": "syllabus.pdf" },
  "urls": { "1007": "http://external.test/files/tide-table.pdf" }
}
```

- `origin` is the address used inside the HTML files. It is replaced by `http://moodle.test` when
  a page is served.
- `pages` maps Moodle paths to HTML files. `type` is what the extension should detect there:
  `course`, `activity`, `dashboard`, `videoservice` or `unsupported`. `allowEmpty` marks a
  supported page that has nothing to download.
- `resources` names the file that the link of a file activity redirects to.
- `urls` gives the target of URL activities.

Later versions of a page (`course-101.update.html`) are not listed. A test puts them in place with
`moodle.override("/course/view.php?id=101", { file: "course-101.update.html" })`. The same call
can answer a path with an error status or a dropped connection.

Scripts in served pages are kept but never run, so a page always looks the same.

## Other saved pages

The directory is configurable. With `MB_E2E_FIXTURES` set, only `tests/smoke.spec.ts` runs. For
every page it checks that the page is detected as what it is, that the scan finishes without an
error and that the popup has something to show:

```bash
MB_E2E_FIXTURES=/path/to/saved/pages npm run test:e2e
```

The directory may contain a `site.json` as above. Without one, every `.html` file in it (including
sub directories) is used and its address is worked out from the page itself: Moodle writes the
rendering script into the id of the body element (`page-course-view-topics`,
`page-mod-assign-view`, `page-my-index`) and the course and module ids into its classes. Files
without that hint are matched by name (`dashboard`, `section`, `course`, `activity`). Links to the
original Moodle are redirected to the fake one. Files behind those links are answered with dummy
files, so nothing but the HTML is needed.

Supported pages without any course, file or activity fail the check. Set `MB_E2E_ALLOW_EMPTY=1` if
the collection contains such pages on purpose, for example a dashboard that was saved before its
course cards were rendered.

## Known bugs

Tests marked with `test.fail()` describe behaviour that is wrong today. Each has a comment that
explains the bug. They are reported as passed while the bug exists and start failing once it is
fixed; remove the `test.fail()` line then.

## Not covered

- Firefox. Playwright can only load extensions into Chromium, so the Firefox build is not
  exercised here.
- Downloading from the video service. Its list of videos is covered, the page with the player is
  not.
- The tiles course format, which loads its sections through Moodle's web service.
- Opening the popup from the toolbar, the update page shown after an extension update and the
  rating hint.
