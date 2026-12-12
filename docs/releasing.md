# Releasing

Releases are made by the **Release** workflow (`.github/workflows/release.yml`). It only starts by hand and never runs on push.

## Release a version

1. On `main`: set the new `version` in `extension/package.json`, run `npm install` in `extension/` so that `package-lock.json` follows, and add `extension/release-notes/vX.Y.Z.md`. Wait for CI to pass.
2. Open **Actions → Release → Run workflow** on `main` and enter the version, for example `1.60.0`. Leave **Dry run** ticked for the first run. A dry run verifies, builds and checks the store credentials. It publishes nothing. The packages are attached to the run as an artifact, so you can install and try them.
3. Run it again with **Dry run** unticked. Tick the stores you want to upload to.

| Input                       | Default | Meaning                                                                                 |
| --------------------------- | ------- | --------------------------------------------------------------------------------------- |
| `version`                   |         | Has to equal the version in `extension/package.json`                                    |
| `dry_run`                   | on      | Publish nothing                                                                         |
| `publish_chrome`            | off     | Upload to the Chrome Web Store and submit for review. It goes live when it is approved. |
| `chrome_rollout_percentage` | empty   | Publish to this share of Chrome users. See the note below.                              |
| `publish_firefox`           | off     | Submit to addons.mozilla.org together with the source code archive                      |

## What the workflow does

| Job                    | What happens                                                                                                                                                                                                                                              |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Preflight              | Checks that the version, `release-notes/vX.Y.Z.md` and a not yet existing tag `vX.Y.Z` line up, that the run is on `main`, that the secrets for the selected stores exist and that the store credentials work (read only).                                |
| Verify and build       | `npm ci`, writes `extension/.env` from the `EXTENSION_API_URL` secret, runs `npm run verify`, lints the Firefox build with the current `web-ext`, and packages the Chrome zip, the Firefox zip and the source code zip for the addons.mozilla.org review. |
| Tag and GitHub release | Creates the tag `vX.Y.Z` on the commit the run uses and a GitHub release with the release notes and both zips.                                                                                                                                            |
| Chrome Web Store       | Uploads the Chrome zip and submits it for review (Chrome Web Store API v2).                                                                                                                                                                               |
| addons.mozilla.org     | Submits the Firefox zip as a listed version with the source code zip and the release notes (`web-ext sign`). It does not wait for the review.                                                                                                             |

The source code zip is the committed state of the repository without the website and without the test tooling that is not needed for the build (end-to-end tests, Moodle version matrix; see `SOURCE_EXCLUDES` in `scripts/release/package.js`), plus the `extension/.env` file of the build, so that a reviewer can reproduce the build exactly. `API_URL` is part of the published extension anyway.

To build the same packages locally: `npm run verify && node scripts/release/package.js` in `extension/`. They are written to `extension/dist/release`.

## If something fails

- **Before "Tag and GitHub release"**: nothing was published. Fix the problem and run the workflow again.
- **A store job fails after the release was created**: fix the cause, for example an expired credential, and use **Re-run failed jobs** on the same run. The packages are kept for 30 days. Alternatively upload the zip from the GitHub release by hand.
- **Chrome: the upload worked, but submitting failed**: the package is a draft in the developer dashboard. Submit it there. A re-run would be rejected, because that version is already uploaded.
- A version that has a tag is released. Do not reuse its number, release the fix as the next version.

## One-time setup

### Environment and secrets

1. Create an environment named `release` under **Settings → Environments**. Under **Deployment branches and tags** choose **Selected branches and tags** and add `main`.
2. Add the secrets below as **environment secrets** of `release`, not as repository secrets. That way only the Release workflow on `main` can read them. A workflow that was changed on another branch cannot.

Do not add required reviewers to the environment, unless you want to approve each of the four jobs that use it.

| Secret                                                    | Needed for              | Value                                                       |
| --------------------------------------------------------- | ----------------------- | ----------------------------------------------------------- |
| `EXTENSION_API_URL`                                       | every release           | The value of `API_URL` in your local `extension/.env`       |
| `CWS_PUBLISHER_ID`                                        | Chrome Web Store        | Publisher ID from the Chrome Web Store developer dashboard  |
| `CWS_SERVICE_ACCOUNT_KEY`                                 | Chrome Web Store, way A | The complete JSON key file of the service account           |
| `CWS_CLIENT_ID`, `CWS_CLIENT_SECRET`, `CWS_REFRESH_TOKEN` | Chrome Web Store, way B | OAuth client and refresh token                              |
| `AMO_JWT_ISSUER`, `AMO_JWT_SECRET`                        | addons.mozilla.org      | From <https://addons.mozilla.org/developers/addon/api/key/> |

A release without store uploads only needs `EXTENSION_API_URL`. If a store is selected and its secrets are missing, the run stops in the preflight.

### Chrome Web Store

The Google account needs 2-step verification. Pick one way to authenticate. If both are configured, the service account is used.

**Way A, service account (recommended, nothing expires)**

1. Create a Google Cloud project and enable the **Chrome Web Store API**.
2. Create a service account. It needs no roles. Create a JSON key for it.
3. In the Chrome Web Store developer dashboard, add the email address of the service account in the **Account** section. A publisher can have one service account.
4. Save the content of the key file as `CWS_SERVICE_ACCOUNT_KEY` and delete the file.

**Way B, OAuth refresh token**

1. Enable the **Chrome Web Store API** in a Google Cloud project and configure the OAuth consent screen (external, with your account as test user).
2. Create an OAuth client ID of type **Web application** with the redirect URI `https://developers.google.com/oauthplayground`.
3. In the [OAuth Playground](https://developers.google.com/oauthplayground), use your own credentials, authorize the scope `https://www.googleapis.com/auth/chromewebstore` with the account that owns the listing, and exchange the code for a refresh token.
4. Save `CWS_CLIENT_ID`, `CWS_CLIENT_SECRET` and `CWS_REFRESH_TOKEN`.

While the consent screen is in the publishing status "Testing", Google expires refresh tokens after 7 days. Set it to "In production" or use way A.

The details are in the [Chrome Web Store API guide](https://developer.chrome.com/docs/webstore/using-api) and the [service account guide](https://developer.chrome.com/docs/webstore/service-accounts).

**Rollout percentage**: the store only offers a partial rollout for listings with more than 10,000 seven-day active users. Below that, leave the input empty. Otherwise the package is uploaded, the submit request fails and you have to submit it in the dashboard. After a partial rollout, raise the percentage in the dashboard.

### addons.mozilla.org

Create API credentials at <https://addons.mozilla.org/developers/addon/api/key/>. "JWT issuer" is `AMO_JWT_ISSUER` and "JWT secret" is `AMO_JWT_SECRET`.

### Branch protection

Under **Settings → Branches** (or **Rules → Rulesets**), protect `main`: require a pull request before merging and require the status checks `Extension` and `Website` from the CI workflow.

## Old manual scripts

`npm run publish` and `npm run release` in `extension/` still exist. They skip the checks above, so use the workflow.
