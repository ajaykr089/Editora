# editora-free.netlify.app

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

## Tokens

`src/styles/tokens.css` holds the shared tokens (ink, paper, highlighter) that the docs and Storybook will
also use. `scripts/build-tokens.mjs` turns the same palette into `@editora/ui-core` theme variables
(`src/styles/ui-theme.generated.css`, generated on every build and dev start), so ui-react components on
the page follow the site's colours and its light / dark switch.

Light / dark: the site follows the system setting until the visitor uses the toggle; the choice is stored
in `localStorage` (`editora-theme`) and applied before first paint by the inline script in `index.html`.

## Before this replaces the live site

- Point the Netlify site's base directory at `sites/web` (see `netlify.toml`).
- Carry over the old site's URLs: the demo pages in `examples/web/*.html`, `docs/*.html` and
  `plugins/*.html` are in its sitemap and need to be kept or redirected.
- Redeploy the docs site: four docs pages linked from here are not live yet (`npm run check:links`).
