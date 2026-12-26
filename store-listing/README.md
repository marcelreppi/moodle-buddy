# Moodle Buddy store listings

Snapshot from December 26, 2026. Each store has its own listing.json with the dashboard fields and screenshot order. Keep the two descriptions separate. The [Chrome listing](https://chromewebstore.google.com/detail/moodle-buddy/nomahjpllnbcpbggnpiehiecfbjmcaeo) uses [plain text](chrome/description.txt). The [Firefox listing](https://addons.mozilla.org/en-US/firefox/addon/moodle-buddy/) uses [formatted text](firefox/description.html) from the public AMO API. The proposed Chrome description adds a “What’s new?” link to GitHub Releases. The remaining wording matches the published listings.

- The published directories contain the four images served by each store at capture time. Chrome served 640 × 400 copies. Firefox includes captions and preview IDs in [listing.json](firefox/listing.json).
- Chrome's icon and small promo tile come from the matching repository assets. Firefox's icon comes from AMO. Chrome's item support visibility value was outside the supplied dashboard view.
- The screenshots directories contain proposed replacements. The generator only writes these PNGs. Updating the store pages is a separate step.

## Regenerate the screenshots

From the repository root, run the following commands. Install the dependencies and browser once per checkout or after upgrading Playwright.

```sh
cd extension
npm ci
npx playwright install chromium
npm run store:screenshots
```

Playwright loads the extension's test build in Chromium against the local demo Moodle. Leave MB_E2E_FIXTURES unset. No store credentials or personal course data are needed. Both sets show the shared popup in Chromium. Firefox gets a tight crop at twice the CSS resolution. Chrome gets the popup centered on a white 1280 × 800 RGB canvas. Fonts and checkbox rendering may vary by operating system.

| View | Chrome | Firefox |
| --- | --- | --- |
| Dashboard with a new lecture | [Wide](chrome/screenshots/01-dashboard.png) | [Popup](firefox/screenshots/01-dashboard.png) |
| Course download | [Wide](chrome/screenshots/02-course.png) | [Popup](firefox/screenshots/02-course.png) |
| Two lectures selected | [Wide](chrome/screenshots/03-selection.png) | [Popup](firefox/screenshots/03-selection.png) |
| Unsupported page | [Wide](chrome/screenshots/04-unsupported.png) | [Popup](firefox/screenshots/04-unsupported.png) |

## What gets published

The [release flow](../docs/releasing.md) submits the packages for review when publishing. A dry run only builds a preview. Neither command synchronizes this directory.

[Chrome](https://developer.chrome.com/docs/webstore/api/reference/rest/v2/publishers.items/publish) publishes on approval. The API has no public release notes field. Apply the proposed description in the Chrome dashboard once. Its [release history link](https://github.com/marcelreppi/moodle-buddy/releases) points to the notes published by the release workflow.

[Firefox](https://extensionworkshop.com/documentation/develop/web-ext-command-reference/#web-ext-sign) receives a listed submission, source archive, reviewer instructions and English release notes. The workflow finishes submission without waiting for approval.
