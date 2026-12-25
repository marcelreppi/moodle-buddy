# Releasing

Run the release locally or start **Actions → Release → Run workflow**. Both use `npm run release` in `extension/`. Actions starts only on manual dispatch. Local releases need no Actions setup.

## Choose a version

Collect user-facing changes in `extension/release-notes/unreleased.md` as PRs land. Keep the `# Unreleased` heading and group bullets under headings such as `## Fixed`. Use Markdown for links, emphasis and code. The update page escapes raw HTML and disables embedded images.

Give `npm run release` or Actions the exact target version. A newer version automatically runs preparation. The current version reuses its existing notes and leaves the draft alone. Older versions are rejected.

### Optional preparation PR

If branch protection requires a PR, or you want to review the version bump separately, run this from `extension/` on a clean release branch.

```sh
npm run release:prepare -- 1.60.0
```

The command infers patch, minor or major from the first changed version component. It updates the package and lockfile, moves everything below `# Unreleased` into `release-notes/v1.60.0.md`, resets the draft to its heading and commits those four files locally. It rejects empty notes, existing versions and downgrades. It does not push, tag or publish.

Review the commit, run `npm run verify`, and merge it into `main` before publishing. The same versioned Markdown supplies GitHub, Firefox and the page that opens after an extension update. Both browser build checks verify that page against the Markdown.

## Run locally

Use Node.js 24, npm and Git 2.38 or newer. For publishing, sign into the GitHub CLI with `gh auth login` or set `GH_TOKEN`. Firefox submission also needs `unzip`.

Keep extension settings and release credentials in separate ignored files. Copy each example only if the corresponding local file is missing.

| Local file | Example | Contents |
| --- | --- | --- |
| `extension/.env` | [`.env.example`](../extension/.env.example) | Public extension settings including the production `API_URL` |
| `extension/.env.release` | [`.env.release.example`](../extension/.env.release.example) | Optional `GH_TOKEN` and credentials for the selected stores |

Move any existing store credentials and `GH_TOKEN` out of `.env` into `.env.release`. Use single quotes around a JSON service account key to preserve escaped newlines. Exported variables take precedence over file values. Actions reads its secrets directly and ignores both files.

To preview the next release, replace the example version with your target version.

```sh
cd extension
npm run release -- 1.60.0
```

A dry run snapshots tracked files and non-ignored untracked files into a temporary checkout. It includes pending changes to `unreleased.md`. Preparation, installation and verification happen there. Your source files, dependencies, Git index and branch stay unchanged. Successful runs replace the following generated output in `extension/dist/`.

- Open `chrome/pages/update/update.html` directly in a browser to see the version and formatted notes. Firefox ships the same page.
- Load `chrome/` or `firefox/` to test the unpacked extension.
- Find the promoted Markdown at `release/release-notes.md`, alongside the ZIPs and Firefox metadata.

Add `--chrome` or `--firefox` to check credentials without uploading. Both dry runs and publishing require a nonblank value for every key in `.env.example`.

To publish, start with a clean `main` matching `origin/main`. This example prepares the version if needed, verifies the packages, pushes any preparation commit to `main`, creates the GitHub release and submits to both stores. Direct preparation requires Git author information and permission to push to `main`. If direct pushes are blocked, use the preparation PR above.

```sh
npm run release -- 1.60.0 --publish --chrome --firefox
```

Omit either store flag to skip that store. With only `--publish`, the script creates the GitHub release and tag. Use `--chrome --rollout 25` for a partial rollout if eligible. Avoid running local and remote releases concurrently.

## Run in Actions

Configure the secrets below, select `main` and enter the version. Keep **Dry run** selected first. Download the packages from the run to try them. To publish, start a new run with **Dry run** cleared and select the desired stores. GitHub provides the token for creating the release.

| Input                       | Default | Meaning                                                                                 |
| --------------------------- | ------- | --------------------------------------------------------------------------------------- |
| `version`                   |         | Current or newer extension version                                    |
| `dry_run`                   | on      | Publish nothing                                                                         |
| `publish_chrome`            | off     | Upload to the Chrome Web Store and submit for review. It goes live when it is approved. |
| `chrome_rollout_percentage` | empty   | Publish to this share of Chrome users. See the note below.                              |
| `publish_firefox`           | off     | Submit to addons.mozilla.org together with the source code archive                      |

## Shared steps

1. Preflight prepares a newer version and checks the version, lockfile, notes, tags and selected store credentials.
2. The build runs `npm ci`, `npm run verify`, production configuration checks and a second Firefox lint with the pinned release version of web-ext. It packages both builds and the committed source for Mozilla. The archived `extension/.env` contains exactly the public settings declared in `.env.example` and used for the build.
3. Publishing pushes a new preparation commit if needed, creates the tag on the verified commit and attaches both browser ZIPs and the release notes to the GitHub release.
4. Chrome uploads the ZIP and submits for review. Firefox submits the same build attached to GitHub plus the source archive and notes. Neither waits for review.

Actions passes the exact preparation commit between jobs in a Git bundle, keeps the packages for 30 days and can submit to both stores in parallel. Locally the stages run in order and stop at the first failure.

## If something fails

- **Preparation or build failure**. A local publish can leave a preparation commit on your branch. Review and push it or merge it through a PR, then retry with the same version from up-to-date `main`. A failed push stops the release before tagging or store uploads.
- **A store fails after the GitHub release**. In Actions fix the cause and use **Re-run failed jobs** on that run. Locally submit any remaining stores by hand using the saved packages in `extension/dist/release/`. Keep the source ZIP for Mozilla. Do not recreate the tag.
- **Chrome: the upload worked, but submitting failed**: the package is a draft in the developer dashboard. Submit it there. A re-run would be rejected, because that version is already uploaded.
- A version that has a tag is released. Do not reuse its number, release the fix as the next version.

## One-time setup

### Optional Actions environment

1. Create an environment named `release` under **Settings → Environments**. Under **Deployment branches and tags** choose **Selected branches and tags** and add `main`.
2. Add the secrets below as **environment secrets** of `release`, not as repository secrets. This limits access to jobs using that environment on `main`.

Do not add required reviewers to the environment, unless you want to approve each of the four jobs that use it.

### Credentials for both paths

For each public setting in `.env.example`, pass the corresponding `EXTENSION_<NAME>` secret to the preflight and build jobs. Store credentials use the same names locally and in Actions.

| Secret                                                    | Needed for              | Value                                                       |
| --------------------------------------------------------- | ----------------------- | ----------------------------------------------------------- |
| `EXTENSION_API_URL`                                       | every release           | The value of `API_URL` in your local `extension/.env`       |
| `CWS_PUBLISHER_ID`                                        | Chrome Web Store        | Publisher ID from the Chrome Web Store developer dashboard  |
| `CWS_SERVICE_ACCOUNT_KEY`                                 | Chrome Web Store, way A | The complete JSON key file of the service account           |
| `CWS_CLIENT_ID`, `CWS_CLIENT_SECRET`, `CWS_REFRESH_TOKEN` | Chrome Web Store, way B | OAuth client and refresh token                              |
| `AMO_JWT_ISSUER`, `AMO_JWT_SECRET`                        | addons.mozilla.org      | From <https://addons.mozilla.org/developers/addon/api/key/> |

Store credentials are required only for selected stores, including during dry runs.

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
