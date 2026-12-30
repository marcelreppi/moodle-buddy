# Releasing

## Preview, prepare and merge

Collect user-facing changes in `extension/release-notes/unreleased.md` as PRs land. Keep the `# Unreleased` heading and group bullets under headings such as `## Fixed`. The update page renders Markdown, escapes raw HTML and disables embedded images.

Run these commands from `extension/` with the exact target version.

```sh
npm run release -- 1.60.0
npm run release -- 1.60.0 --prepare
```

1. **Preview**. The first command is a dry run. It prepares a newer version in a temporary checkout or reuses the current version and its notes. Review the output described below.
2. **Prepare**. Start from a clean `main` matching `origin/main`. The second command creates `release/v1.60.0`, updates the package and lockfile, promotes the draft to `release-notes/v1.60.0.md`, resets the draft to its heading and commits the four files. It pushes only the release branch and opens a PR against `main`. Git push access and an authenticated GitHub CLI are required. The branch stays checked out locally.
3. **Review**. CI runs its normal checks, the tests against real Moodle sites and a release dry run with a test endpoint and no store credentials. The required `Extension` check waits for every Real Moodle E2E version to pass on release PRs. Ordinary PRs skip that suite. Download the `release-preview` artifact to inspect the proposed packages.
4. **Merge to publish**. Merging is the final approval. The Release workflow verifies the exact merged commit, creates the GitHub release and submits to Chrome and Firefox in parallel. Keep the preparation commit intact or use a squash merge so that the merge commit increases the version relative to its first parent.

The standalone `npm run release:prepare -- 1.60.0` remains available to create only a local commit. Use the exact release branch name above if opening the PR by hand.

## Run locally

Use Node.js 24, npm and Git 2.38 or newer. For publishing, sign into the GitHub CLI with `gh auth login` or set `GH_TOKEN`. Firefox submission also needs `unzip`.

Keep extension settings and release credentials in separate ignored files. Copy each example only if the corresponding local file is missing.

| Local file | Example | Contents |
| --- | --- | --- |
| `extension/.env` | [`.env.example`](../extension/.env.example) | Public extension settings including the production `API_URL` |
| `extension/.env.release` | [`.env.release.example`](../extension/.env.release.example) | Optional `GH_TOKEN` and credentials for the selected stores |

Move any existing store credentials and `GH_TOKEN` out of `.env` into `.env.release`. Use single quotes around a JSON service account key to preserve escaped newlines. Exported variables take precedence over file values. Actions reads its variables and secrets directly and ignores both files.

To preview the next release, replace the example version with your target version.

```sh
cd extension
npm run release -- 1.60.0
```

A dry run snapshots tracked files and non-ignored untracked files into a temporary checkout. It includes pending changes to `unreleased.md`. Preparation, installation and verification happen there. Your source files, dependencies, Git index and branch stay unchanged. Successful runs replace the following generated output in `extension/dist/`.

- Open `chrome/pages/update/update.html` directly in a browser to see the version and formatted notes. Firefox ships the same page.
- Load `chrome/` or `firefox/` to test the unpacked extension.
- Find the promoted Markdown at `release/release-notes.md`, alongside the ZIPs and Firefox metadata.

After the build and tests, the release command signs in to both stores with the credentials from `.env.release` and reads the status of the extension. The check itself uploads and changes nothing. If it fails, a dry run only prints a warning, while publishing stops before creating the GitHub release. In Actions the check runs in the preflight job, which holds the store credentials. Pass only `--chrome` or `--firefox` to check a single store, or `--skip-store-check` to preview without store credentials. Both dry runs and publishing require a nonblank value for every key in `.env.example`.

## Adding an extension environment variable

Use this checklist for each public build setting. Replace `NAME` with the variable name. Use the same name locally and in Actions. These values ship in the extension and the Firefox source archive. Keep private credentials in `.env.release` and out of `.env.example`.

- [ ] Declare `NAME=` in [extension/.env.example](../extension/.env.example). Every declared key is required.
- [ ] Set a nonblank value in your ignored `extension/.env` for local releases and in `extension/.env.dev` for development.
- [ ] Add a safe test value to [extension/.env.e2e](../extension/.env.e2e). Set `NAME` to that same literal value in the release PR preview step of [ci.yml](../.github/workflows/ci.yml).
- [ ] Map `NAME: ${{ vars.NAME }}` in **both** the preflight and build steps of [release.yml](../.github/workflows/release.yml).
- [ ] Add `NAME` with the production value under **Settings → Environments → release → Environment variables**. Record the variable name and setup status in the PR.
- [ ] Run `npm run verify` and a local dry run from `extension/`. After the mapping reaches `main`, run **Actions → Release → dry-run** before merging the next release PR.

The verification suite checks the committed test values and workflow mappings. Only the Actions dry run can confirm that the release jobs receive the configured GitHub variable.

## Manual publishing and recovery

Use `npm run release -- 1.60.0 --publish` only if automatic publication did not complete and no tag or GitHub release exists. Start on clean, up-to-date `main` at the release merge commit. Avoid concurrent manual and automatic runs.

Both paths require a merged PR from this repository's `release/vX.Y.Z` branch into `main` at the exact commit being published. The package version must increase, match the branch and lockfile, have nonempty versioned notes and be newer than existing release tags. The checks run again before creating the GitHub release. Publishing never prepares a version or pushes to `main`.

Publishing defaults to both stores. To select a single store manually, pass only `--chrome` or `--firefox`. Use `--chrome --rollout 25` for an eligible partial Chrome rollout. The GitHub release includes both ZIPs regardless of store selection.

## Run in Actions

Open **Actions → Release → Run workflow** on `main`, enter the target version and choose a mode.

- `dry-run` is the default. It checks the credentials of the selected stores, or of both stores if none is selected, and keeps packages for 30 days. Extract a browser ZIP to open `pages/update/update.html`.
- `prepare` opens the release PR. Configure `RELEASE_PR_TOKEN` in the release environment for this mode only. Use a fine-grained token scoped to this repository with read and write access to contents and pull requests so the PR triggers CI. Local PR creation and automatic publication do not require this secret.
- `publish` runs the manual recovery flow above. Leaving both store selections blank publishes to both.

## If something fails

- **Preparation or build failure**. If the branch was pushed but PR creation failed, open a PR from that branch. If a merged release fails before tagging, fix the cause and rerun the failed jobs on that merge.
- **A store fails after the GitHub release**. In Actions fix the cause and use **Re-run failed jobs** on that run. Locally submit any remaining stores by hand using the saved packages in `extension/dist/release/`. Keep the source ZIP for Mozilla. Do not recreate the tag.
- **Chrome: the upload worked, but submitting failed**: the package is a draft in the developer dashboard. Submit it there. A re-run would be rejected, because that version is already uploaded.
- A version that has a tag is released. Do not reuse its number, release the fix as the next version.

## One-time setup

### Optional Actions environment

1. Create an environment named `release` under **Settings → Environments**. Under **Deployment branches and tags** choose **Selected branches and tags** and add `main`.
2. Add `API_URL` as an **environment variable** of `release` and the store credentials below as **environment secrets**, not at repository level. This limits access to jobs using that environment on `main`.

Leave required reviewers off the environment to use the PR merge as the final approval.

### Settings and credentials for both paths

For each public setting in `.env.example`, pass the environment variable of the same name to the preflight and build jobs. All settings and store credentials use the same names locally and in Actions.

| Name                                                      | Needed for              | Value                                                       |
| --------------------------------------------------------- | ----------------------- | ----------------------------------------------------------- |
| `API_URL`                                                 | every release           | The value of `API_URL` in your local `extension/.env`       |
| `CWS_PUBLISHER_ID`                                        | Chrome Web Store        | Publisher ID from the Chrome Web Store developer dashboard  |
| `CWS_SERVICE_ACCOUNT_KEY`                                 | Chrome Web Store, way A | The complete JSON key file of the service account           |
| `CWS_CLIENT_ID`, `CWS_CLIENT_SECRET`, `CWS_REFRESH_TOKEN` | Chrome Web Store, way B | OAuth client and refresh token                              |
| `AMO_JWT_ISSUER`, `AMO_JWT_SECRET`                        | addons.mozilla.org      | From <https://addons.mozilla.org/developers/addon/api/key/> |

Store credentials are required for both stores unless you select a single one, including during dry runs. Only a local dry run with `--skip-store-check` needs none.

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
