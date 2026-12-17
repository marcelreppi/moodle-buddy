<p align="center">
   <a href="https://moodlebuddy.com">
      <img src="website/public/mb-128.png" alt="Moodle Buddy" width="32">
   </a>
   <h2 align="center">MoodleBuddy</h2>
   <p style="width: 600px; margin: auto; text-align: center;">
      Moodle Buddy offers mass file download and notification functionality for the Moodle learning management platform. Students can download all learning materials with just one click and see updates to their courses immediately.
   </p>
</p>

## Installation

The plugin is available for both **Chrome** and **Firefox**.

<a href="https://chrome.google.com/webstore/detail/moodle-buddy/nomahjpllnbcpbggnpiehiecfbjmcaeo"><img src="https://user-images.githubusercontent.com/585534/107280622-91a8ea80-6a26-11eb-8d07-77c548b28665.png" alt="Get Moodle Buddy for Chromium"></a>

![Version](https://img.shields.io/chrome-web-store/v/nomahjpllnbcpbggnpiehiecfbjmcaeo)
![Users](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fmoodlebuddy.com%2Fapi%2Fstore-stats&query=%24.chrome.users&label=users&color=blue)
![Ratings](https://img.shields.io/chrome-web-store/rating/nomahjpllnbcpbggnpiehiecfbjmcaeo)

<a href="https://addons.mozilla.org/addon/moodle-buddy/"><img src="https://user-images.githubusercontent.com/585534/107280546-7b9b2a00-6a26-11eb-8f9f-f95932f4bfec.png" alt="Get Moodle Buddy for Firefox"></a>

![Version](https://img.shields.io/amo/v/moodle-buddy)
![Users](https://img.shields.io/amo/users/moodle-buddy)
![Ratings](https://img.shields.io/amo/rating/moodle-buddy)

## Usage

1. Log into your university's Moodle system
2. Visit any of the following Moodle webpages:
   - Moodle Dashboard/Course Overview (URL ending on /my)
   - Any Moodle course page (URL includes /course)
   - Course activity pages (e.g. URL includes /mod/assign)
   - Moodle video page (URL includes /videoservice)
3. Click the Moodle Buddy icon in the extension bar of your browser
4. Explore all the features Moodle Buddy has to offer

## Full Feature List

### Course Page

- Download all course resources with one click
- Scans single Moodle courses for new resources
- Scans single Moodle courses for new activities (Assignment Uploads, Forums, etc.)
- Shows you when new resources or activities have been detected
- Download only new resources from a course
- Filter downloadable resources for files and folders
- Modify file names of the downloaded resources

### Dashboard

- Shows updates (resources & activities) for all courses from the dashboard page
- Download new resources directly from the dashboard page
- Scans your courses in the background (if you are logged in) and notifies you if there are updates

# Licensing

Usage of this codebase is permitted according to the GNU Affero General Public License v3 (AGPL-3.0).

**READ THE [FULL LICENSE](LICENSE) BEFORE USING.**

You MUST:

- Respect the copyright which is held by the maintainers of this project
- Disclose all changes you made to the code and also publish any code directly based on this code
- Give attribution to the original maintainers when using this project (especially when used commercially)

You can not:

- Sublicense this codebase
- Expect any liability, warranty or similar by the original maintainers. However, we want to improve this project as much as possible so feedback is heard!

# For Developers

All commands need to be run in the `extension` directory

## Setup

1. Install dependencies

```bash
npm install
```

## Development

Run one command for the browser you want to develop in:

| Command               | Browser         |
| --------------------- | --------------- |
| `npm run dev:chrome`  | Chrome          |
| `npm run dev:ff`      | Firefox         |
| `npm run dev:nightly` | Firefox Nightly |

`npm run dev` is short for `npm run dev:ff`.

The command builds the extension, opens the browser with the extension installed and keeps running. Every time you save a file it rebuilds and reloads the extension in the browser. Press `Ctrl + C` or close the browser to stop.

- The browser uses its own profile in `extension/.dev-profiles`, separate from your normal browser. It is kept between runs, so you stay logged in to your Moodle.
- The development build is written to `extension/build-dev`, one directory per browser. You can run a production build, `npm run verify` or a second browser while a dev command is running.
- To open a page on start, pass its URL: `npm run dev:chrome -- https://moodle.example.com`
- A reload restarts the whole extension. An open popup closes, and a Moodle tab that is already open keeps the old content script until you refresh it.
- Press `R` in the terminal to reload the extension by hand.

## Debugging

- When using Firefox the _Browser Console_ opens together with the browser. Click the Cog Icon and enable _Show Content Messages_. This makes the log statements from the code show up in the console.
- When using Chrome open `chrome://extensions` and click _service worker_ on the Moodle Buddy card to see the logs of the background script. The logs of the popup are in its own DevTools: right-click the popup and choose _Inspect_.
- `npm run debug:ff` is `npm run dev:ff` with `NODE_ENV=debug`.

## Verify

Run `npm run verify` before you open a pull request. It runs the type check, the formatting check, the unit tests, the production builds for both browsers and the checks on these builds. CI runs the same command.

## Tests

- `npm test` runs the unit tests.
- `npm run test:e2e` builds the extension and runs the end-to-end tests in Chromium. They load the
  built extension, open pages of a fake Moodle and check the popup and the downloaded files. Run
  `npx playwright install chromium` once before. See [extension/e2e/README.md](extension/e2e/README.md).

## Design lab

`npm run build:lab` writes the design lab to `build-lab`. Open `build-lab/lab/index.html` in a
browser: it shows the popup in every design and every situation, with made-up Moodle data and
without a browser extension or a Moodle. The designs live in `src/popup/designs`, the lab itself
in `src/lab`. `node scripts/lab-shot.mjs <out.png> "design=slate&theme=dark"` takes a picture of it.

## Build

Requirements: Node.js 24 with npm 11. Other current versions usually work too, CI and the release builds use these.

1. `npm ci`
2. `npm run build:ff` for Firefox or `npm run build:chrome` for Chrome

The build is written to `extension/build`.

Production builds read `extension/.env`, see `.env.example`. It only sets `API_URL`, the backend endpoint of the extension. Without the file the build works and contains no endpoint.

## Release

See [docs/releasing.md](docs/releasing.md).
