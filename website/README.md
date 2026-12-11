# Moodle Buddy Website

The website of Moodle Buddy at [moodlebuddy.com](https://moodlebuddy.com), built with
[Nuxt](https://nuxt.com) and [Tailwind CSS](https://tailwindcss.com) and generated as a static site.

## Pages

| Route        | Purpose                                                                  |
| ------------ | ------------------------------------------------------------------------ |
| `/`          | Landing page                                                             |
| `/install`   | Opened by the extension after it was installed                           |
| `/uninstall` | Opened by the browser after the extension was removed (`?browserId=...`) |
| `/privacy`   | Privacy statement                                                        |

The extension links to these routes, so they must keep working.

## Commands

All commands need to be run in the `website` directory. Node.js 22.22 or newer is required.

```bash
npm install        # Install dependencies
npm run dev        # Start the dev server on http://localhost:3000
npm run generate   # Generate the static site into .output/public
npm run preview    # Serve the generated site locally
npm run lint       # ESLint
npm run typecheck  # Type check with vue-tsc
```

## Good to know

- **Store numbers.** Ratings, user counts and GitHub stars are fetched once per build by
  `modules/store-stats.ts`. A number that cannot be fetched is left out of the page. Set
  `STORE_STATS=off` to build without network access.
- **Browser detection.** A tiny inline script sets `data-browser` on `<html>` before the first
  paint. CSS then leads with the store button of the visitor's browser (see `main.css`).
- **Product visuals.** The popups shown on the site are HTML replicas of the extension's popup
  (`app/components/mock`, `app/assets/css/mock.css`), not screenshots. Update them when the
  popup changes.
- **Analytics.** Clicks are tracked with Umami through `data-umami-event` attributes. Keep the
  existing event names so the statistics stay comparable.
- **Open Graph image.** `public/og.png` is a 1200x630 rendering of the hero section.
