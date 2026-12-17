# Moodle Buddy Website

The website of Moodle Buddy at [moodlebuddy.com](https://moodlebuddy.com), built with
[Nuxt](https://nuxt.com) and [Tailwind CSS](https://tailwindcss.com). The pages are prerendered; the
only server route is `/api/store-stats`.

## Pages

| Route                              | Purpose                                                                  |
| ---------------------------------- | ------------------------------------------------------------------------ |
| `/`                                | Landing page                                                             |
| `/install`                         | Opened by the extension after it was installed                           |
| `/uninstall`                       | Opened by the browser after the extension was removed (`?browserId=...`) |
| `/privacy`                         | Privacy statement                                                        |
| `/download-moodle-files`           | Guide: download all files from a Moodle course                           |
| `/de/moodle-dateien-herunterladen` | The same guide in German                                                 |

The extension links to these routes, so they must keep working.

## Commands

All commands need to be run in the `website` directory. Node.js 22.22 or newer is required.

```bash
npm install        # Install dependencies
npm run dev        # Start the dev server on http://localhost:3000
npm run generate   # Generate the static site into .output/public
npx playwright install chromium firefox --only-shell  # Once for browser tests
npm test           # Test the generated site after npm run generate
npm run preview    # Serve the generated site locally
npm run lint       # ESLint
npm run typecheck  # Type check with vue-tsc
```

## Good to know

- **Store numbers.** Ratings, user counts and GitHub stars are fetched by
  `server/utils/storeStats.ts`. Every build takes a snapshot (`modules/store-stats.ts`), so the
  pages are rendered with numbers. In the browser, `useStoreStats` then replaces them with the
  current ones from `/api/store-stats`, which asks the stores at most once per hour. A number
  that cannot be fetched is left out of the page, and without the API route the numbers of the
  build stay. Set `STORE_STATS=off` to build without network access.
- **Browser detection.** A tiny inline script sets `data-browser` on `<html>` before the first
  paint. CSS then leads with the store button of the visitor's browser (see `main.css`).
- **Product visuals.** The popups shown on the site are HTML replicas of the extension's popup
  (`app/components/mock`, `app/assets/css/mock.css`), not screenshots. Update them when the
  popup changes.
- **Analytics.** Clicks are tracked with Umami through `data-umami-event` attributes. Keep the
  existing event names so the statistics stay comparable. The client plugin starts Umami once
  Nuxt has restored the query string to avoid counting temporary URLs as pageviews.
  Playwright tests intercept all requests and use a local tracker stub so test visits and
  feedback never reach production.
- **Search engines.** Pages that should be found call `usePageSeo` and are listed in
  `public/sitemap.xml`. `tests/seo.spec.js` checks both. Keep the two guides in sync, they point
  to each other as translations.
- **Open Graph image.** `public/og.png` is a 1200x630 rendering of the hero section.
