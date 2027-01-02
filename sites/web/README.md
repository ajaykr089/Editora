# editorakit.dev

The Editora home page, component gallery and playgrounds, built with Editora's own components.
The design direction is in [`design/site-redesign/direction.html`](../../design/site-redesign/direction.html).

This is its own npm project (own `package-lock.json`, not a workspace of the repo). It installs the
**published** `@editora/*` packages, like the docs site does, so what the site shows is what users get.

```bash
npm ci
npm run dev           # http://localhost:5173, rendered in the browser
npm run build         # client + server build, then pre-renders every route into dist/client
npm run preview       # serves dist/client the way Netlify does (port 4173, or --port N)
npm run check:links   # every link to the docs, Storybook and GitHub must return 200
npm run typecheck
npm test              # the Markdown page's logic (Node 22.18 or later)
```

## How it is built

- `src/routes.ts` lists the pages. `scripts/prerender.mjs` renders each one to `dist/client/<path>/index.html`
  (plus `404.html`, `sitemap.xml`, `robots.txt`) with its title, description, canonical URL, social tags and,
  on the home page, the structured data and search-engine verification tags carried over from the old page.
  The browser then hydrates the page.
- Pages are full page loads between pre-rendered files, cross-faded with the View Transitions API where the
  browser supports it. There is no client-side router.
- Each page is its own chunk, preloaded from its HTML. The search palette (`@editora/ui-react` CommandPalette)
  loads only when someone opens it.
- The app script loads after first paint (`deferEntry` in the pre-render): the page is complete HTML, so it
  paints at once and the script hydrates it a frame later. Page chunks are preloaded at low priority.
- `SITE_OFFLINE=1 npm run build` skips the GitHub star count. The header shows the count from 50 stars up.
- The pre-render measures the hero editor (its chunk and CSS, minus what the page already loads, gzipped) and
  prints that figure in the proof strip, so the number on the page is the number the page ships.

## Home page

- The hero editor is pre-rendered as a static preview; after hydration it types one line while the real
  `@editora/react` editor downloads, then the real editor takes over (a click or focus skips ahead).
- The showcase renders four ui-react blocks copied with `npx @editora/cli add block-… --copy` into
  `src/blocks` (the CLI nests them in `src/blocks/blocks`). Keep them unedited: `npx @editora/cli diff` should
  report them up to date, and `.prettierignore` stops Prettier reformatting them.
- `src/home/live-editor.css` points the editor's theme variables at the site tokens. It also gives toolbar icons
  `fill: currentColor` and themes the dropdowns, which the default editor theme leaves black and white.

## Components and Blocks pages

- `/components` is generated from `src/data/components.generated.json`. Refresh it with
  `npm run build:components` after upgrading `@editora/ui-react`. It reads the installed package's entry points,
  the docs Markdown in this repo (descriptions and guide pages), the story titles in `.storybook/stories` (ids as
  Storybook makes them, so new stories link as soon as Storybook is redeployed) and the CLI's own catalogue
  (`editora list`), and prints what it could not match. Components without a docs guide page take their
  description from `scripts/component-descriptions.json`. The output is committed,
  so builds need no network.
- The live tiles are in `src/components-page/previews.tsx` (names in `preview-names.ts`), loaded as one chunk when
  the section scrolls near.
- `/blocks` renders the CLI-copied blocks one by one as they scroll near. App shell and Not found are full pages
  with their own `<main>`, so they are listed without a live render.
- The admin template screenshots in `public/templates` were taken with Playwright from
  `examples/admin-templates` running locally (`?latency=0`, reduced motion, 1440x900).
- `npm run check:links` fetches every docs, Storybook and GitHub link from the live sites. Links to new docs
  pages fail until the docs site is redeployed.
- `npm run audit:links` checks every link and `#id` on every built page (and the gallery and search links in
  the JS chunks) without the network: internal pages against `dist/client` and `_redirects`, docs links against
  the docs' local build (`examples/editora-docs/build`, what its next deploy publishes). Add `-- --external` to
  fetch every other link too (set `GITHUB_TOKEN` to lift GitHub's rate limit). `npm run audit:docs-links` does
  the same for the whole docs build, checking its links to this site against `dist/client`.

## Guides, About and ads

- Each guide is a Markdown file in `src/guides`, listed in `src/guides/index.ts`, with a one-line page in
  `src/pages/guides`. Write a guide only from results you have measured, and change `updated` when its text changes.
- `public/consent.js` decides which pages may show ads: not the tools, nor the about, support and privacy pages.
  Keep the privacy page's text the same as that rule.
- The old demo pages are `noindex` except the toast demo (`scripts/legacy.mjs`).

## Editor playground and theme builder

- `/editor` loads one of three presets, each its own chunk in `src/editor-page/presets`. The pre-render imports
  them on the server to count their plugins and measures each chunk's gzipped JS and CSS, so the figures on
  the preset buttons come from the build. The text is kept when the preset changes.
- `/markdown` is the published `@editora/markdown-editor` with documents, templates, checks and export around it
  (`src/markdown-page`, loaded as one chunk after hydration; KaTeX loads when a document has a `$`). Documents live
  in `localStorage` (`store.ts`). `analyse.ts` finds the headings and problems; `npm test` covers it, the file
  handling and the templates. The HTML export renders the same component off screen, so it matches the preview.
  `public/consent.js` keeps ads off this page.
- `/themes` uses the docs site's theme builder model (presets, contrast checks with fixes, CSS, React, Tailwind
  and JSON output, share links). `scripts/sync-theme-model.mjs` copies it into `src/themes-page/model.generated.ts`
  on every dev start and build (gitignored), so both builders make the same themes. The theme functions come
  from `@editora/ui-core/runtime`, not the package root, which would load every component (2.1 MB).

## Tokens

`src/styles/tokens.css` holds the shared tokens (ink, paper, highlighter) that the docs and Storybook will
also use. `scripts/build-tokens.mjs` turns the same palette into `@editora/ui-core` theme variables
(`src/styles/ui-theme.generated.css`, generated on every build and dev start), so ui-react components on
the page follow the site's colours and its light / dark switch.

Light / dark: the site follows the system setting until the visitor uses the toggle; the choice is stored
in `localStorage` (`editora-theme`) and applied before first paint by the inline script in `index.html`.

## Old URLs

`scripts/legacy.mjs` runs after the pre-render. It copies the old site's standalone demo pages from
`examples/web` (and their `assets/css|js|img`) to their old paths, writes `_redirects` sending the old
`docs/*` and `plugins/*` pages to the docs site (301). The old internal test pages (the ones the old robots.txt
hid) and two pages that only ran in local development are not published; their URLs redirect to `/editor`. The
demo pages load Editora from jsDelivr, so they work without this repo's builds.
`npm run preview` follows `_redirects` the way Netlify does.

## Fonts

Each web font has a fallback face (Arial with `size-adjust`, in `tokens.css`) that wraps text the same way,
so the page does not shift when the web font arrives. No font is preloaded: preloading the two first-screen
fonts removed the shift too, but delayed first paint by about 0.45 s on a throttled phone.

## Your own domain

Every address is a build setting, so moving domains is configuration, not code:

| Setting | Used for | Default |
| --- | --- | --- |
| `SITE_URL` | canonical URLs, sitemap, robots.txt, structured data, llms.txt, the copied demo pages | `https://editorakit.dev` |
| `DOCS_URL`, `STORYBOOK_URL` | links to the docs and Storybook | `https://docs.editorakit.dev`, `https://storybook.editorakit.dev` |
| `GOOGLE_SITE_VERIFICATION`, `BING_SITE_VERIFICATION` | search engine ownership tags on the home page | the old editora-free.netlify.app tokens, used only on that address (editorakit.dev is verified through DNS) |

The docs read `EDITORA_SITE_URL` (and their existing `DOCS_SITE_URL`, `DOCS_STORYBOOK_URL`), and Storybook reads
`STORYBOOK_EDITORA_SITE_URL`.

## Search engines and AI agents

- Every page has a specific title (under 60 characters) and description (about 150), one `h1`, a canonical
  URL, Open Graph and Twitter tags, and schema.org JSON-LD: WebSite, Organization, SoftwareApplication,
  SoftwareSourceCode and FAQPage on the home page; WebPage or CollectionPage with breadcrumbs elsewhere; an
  ItemList of every component on `/components`.
- The FAQ on the home page (`src/data/faq.ts`) feeds the page, the FAQPage data and the AI files. Keep its
  answers true for the current release.
- `scripts/ai-files.mjs` writes `/llms.txt`, `/llms-full.txt` and a Markdown version of each page
  (`/index.md`, `/components.md`...), linked from each page's head. robots.txt names the major AI crawlers.

## Hosting

https://editorakit.dev is a Cloudflare Worker that only serves static files (`wrangler.jsonc`). Cloudflare builds
it from `main` with `npm ci && npm run build` in `sites/web`, then runs `npx wrangler deploy`. `public/_headers`
sets the response headers; `scripts/legacy.mjs` writes `_redirects`. Cloudflare serves pages without `.html`,
and redirects `/page` to `/page/` when the page is a folder.

The old Netlify site, editora-free.netlify.app, still builds from this folder, but `netlify.toml` turns it into
one rule that sends every address to the same path on editorakit.dev.

## Before this replaces the live site

- `src/shell/tabs-scroll-shim.ts` stops `<ui-tabs>` from scrolling the page on load (fixed in ui-core on branch
  `fix/ui-tabs-page-scroll`). Delete it and its import in `entry-client.tsx` after upgrading to a ui-core release
  with that fix.
- Redeploy the docs site: four docs pages linked from here are not live yet (`npm run check:links`).
