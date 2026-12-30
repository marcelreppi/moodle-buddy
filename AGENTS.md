# Project agent instructions

- Do not add explicit Vue component `name` blocks in Nuxt components unless there is a concrete need. Nuxt already infers component names from file paths.
- Do not put key-value parameters in URL fragments. Use regular query parameters unless the user explicitly asks otherwise.

## Code style

- No magic numbers or strings. Give them a named constant that says what they mean.
- A constant object (like `COMMANDS`) has UPPER_SNAKE_CASE keys, and each value is the same as its key.
- A function name says what it returns. A function that returns a boolean reads as a question (`isLoginPage`, `hasWebPageExtension`).
- No nested ternaries. Use early returns or a small named function instead.
- Do not check the same condition twice. Restructure the data so the check is not needed, for example by keeping related values in one map instead of two.
- Keep handlers short. Move a separate step into a method with a name that says what it does.
- Prefer slightly more verbose code with very clear variable and function names that reads much easier and straight-forward.
- Extract the condition of a longer if statement into boolean variables with clear names.
- Generally prefer if statements with brackets rather than one-liners. Very short one-liners up to roughly 30 characters are acceptable.
- Try to avoid complex logic or fallbacks inside HTML templates (Vue, TSX, etc.).
- Avoid comments at all cost, especially for obvious things. Let variable and function names speak for themselves. Only add comments for weird edge cases or special additional context.
- Test code lives in test files. Helpers, fakes and fixtures that only tests use go into a file in a test folder (`tests/`, `test/`, `e2e/`), never into a production file. Test files may import from production code, but production code never imports from test files.

## Changing things safely

The extension is used by many students on many different Moodle installations. Treat every change as one that can break it for them.

- Before you call a change done, run `npm run verify` in `extension/`. It is the single gate: type check, formatting, unit tests, production builds for Chrome and Firefox, build checks, `web-ext lint` and, if present, the optional local extended suite. CI runs the same command. Do not replace it with a subset, and do not weaken or skip a check to get it green.
- Parser and model changes (`extension/src/models`, page detection, anything that reads Moodle HTML) must keep all fixture suites green. If a fixture fails, fix the code, not the fixture.
- A changed snapshot is a behaviour change. Update snapshots only on purpose and explain in the commit message which output changed and why that is correct.
- `scripts/check-build.js` pins the extension permissions and the Firefox add-on ID. Change them only when the task asks for it, and say so in the pull request.
- Releases go through the Release workflow, see `docs/releasing.md`. Do not create tags or GitHub releases, upload to the stores or bump the version unless you are asked to.

## Extension environment variables

- When adding a public build setting, follow [Adding an extension environment variable](docs/releasing.md#adding-an-extension-environment-variable). Include the required `<NAME>` environment variable and its setup status in the PR. Never include secret values.

## Extension release notes

- For every PR, consider what students should know after updating. Append a concise bullet for each user-facing change to `extension/release-notes/unreleased.md` under the appropriate Markdown heading, such as `## Added`, `## Changed` or `## Fixed`. Describe the effect on users. Skip internal-only changes.
- Preserve other pending entries. The update page renders the versioned Markdown directly. Do not copy release notes into HTML or edit past releases. When asked to prepare a version, run `npm run release:prepare -- X.Y.Z` in `extension/`.
