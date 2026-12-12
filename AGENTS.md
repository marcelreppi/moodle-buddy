# Project agent instructions

- Do not add explicit Vue component `name` blocks in Nuxt components unless there is a concrete need. Nuxt already infers component names from file paths.
- Do not put key-value parameters in URL fragments. Use regular query parameters unless the user explicitly asks otherwise.

## Changing things safely

The extension is used by many students on many different Moodle installations. Treat every change as one that can break it for them.

- Before you call a change done, run `npm run verify` in `extension/`. It is the single gate: type check, formatting, unit tests, production builds for Chrome and Firefox, build checks, `web-ext lint` and, if present, the optional local extended suite. CI runs the same command. Do not replace it with a subset, and do not weaken or skip a check to get it green.
- Parser and model changes (`extension/src/models`, page detection, anything that reads Moodle HTML) must keep all fixture suites green. If a fixture fails, fix the code, not the fixture.
- A changed snapshot is a behaviour change. Update snapshots only on purpose and explain in the commit message which output changed and why that is correct.
- `scripts/check-build.js` pins the extension permissions and the Firefox add-on ID. Change them only when the task asks for it, and say so in the pull request.
- Releases go through the Release workflow, see `docs/releasing.md`. Do not create tags or GitHub releases, upload to the stores or bump the version unless you are asked to.
