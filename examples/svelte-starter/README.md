# Svelte starter with Editora

A Svelte 5 app (SvelteKit as a single-page app, Vite, TypeScript) built with [Editora UI](https://editora-ecosystem.netlify.app/docs/ui-core) web components and the Editora rich text editor:

- **Landing page**: hero, features, pricing and FAQ.
- **Blog**: a list of posts and a page for each, written in the admin area.
- **Sign in and sign up**, with field errors and a `?next=` return to the page that asked.
- **Admin area**: dashboard with metrics and charts, orders with search, a status filter and paging (kept in the URL), an order page that changes its status, posts with the rich text editor, and settings (profile, password, sample data).

## Run it

```bash
npm install
npm run dev
```

`npm run check` type-checks with `svelte-check`. `npm run build` builds into `build/`.

Open http://localhost:5173 and sign in with **demo@example.com** and the password **editora-demo**, or create an account. Node.js 20.19 or later.

## How it fits together

```
src/routes/+layout.svelte        Theme, the components every page uses, navigate events, focus after navigation
src/routes/+layout.ts            ssr = false: a single-page app
src/routes/app/+layout.ts        Sign-in guard for the admin area (src/lib/guards.ts)
src/routes/app/+layout.svelte    The admin layout; loads the components only it uses (src/lib/app-elements.ts)
src/routes/**/+page.ts           Each page's data
src/lib/api/                     The pretend backend (see below)
src/lib/                         Auth state, theme, confirm dialog, form errors, sanitizing
src/lib/components/              Page frames: public pages, sign-in pages, the post editor
```

Files in `src/lib` are imported as `#lib/...`, a subpath import declared in `package.json` (SvelteKit 3 replaced `$lib` with it).

**Custom elements in Svelte.** Svelte renders `ui-*` and `editora-editor` as they are, and sets a value as a property when the element has one, otherwise as an attribute. Values that are not text, such as a chart's data or the sidebar's links, are passed as JSON. Pass `undefined` to remove an attribute. Events use the usual `on` prefix, custom ones included: `ondebounced-input`, `oncontent-change`, `onclose`.

**Data comes from `load`.** A list page's `+page.ts` returns the request without waiting for it, and the page shows placeholders with `{#await}` until it answers. A page for one order or post waits, so an address with nothing at it is a real 404 (`+error.svelte`). The orders list keeps its rows on screen while the next search loads, so typing does not flash.

**A pretend backend.** Everything under `src/lib/api` keeps its data in `localStorage` and answers after a short delay, like a server would. Each function is async and throws `ApiError` with a message and per-field errors, so replacing a file with `fetch` calls to your API leaves the pages unchanged. Settings has a button that puts the sample data back.

**Forms read like native ones.** Editora's fields (`ui-input`, `ui-password-field`, `ui-select`, `ui-switch`, `ui-checkbox`) are form-associated, so `new FormData(form)` reads them, `required` works, and a form reset clears them. A field shows an error with `validation="error"` and `data-error="..."`. After a failed save, focus moves to the first field with an error (`src/lib/form-errors.ts`).

**The editor is a form field too.** `<editora-editor>` takes `name`, `required`, `aria-labelledby`, `aria-describedby` and `aria-invalid`; the post editor uses them so a screen reader reads its label and error. The post body is HTML: the blog runs it through DOMPurify (`src/lib/sanitize.ts`) before showing it.

**Light and dark.** `src/lib/theme.ts` builds the `--ui-*` variables with `createThemeTokens` from `@editora/ui-core/runtime` and writes them before the first render, so there is no flash. Light is the default, dark follows the system, and the toggle stores the visitor's choice. Change the brand colour with `accentPalette` in that file.

**Links go through the router.** SvelteKit handles plain `<a>` links. Editora's links (sidebar, pagination, link buttons) send a cancelable `navigate` event first; the root layout cancels it and hands the address to `goto`, so moving between pages never reloads, and a link to the same page (a page number) keeps focus where it is.

## Deploy it

`npm run build` writes a static site to `build/`, with `200.html` as the page for every address. Point your host's fallback at it: Surge uses `200.html` as it is; on Netlify, add a file `static/_redirects` with the line `/* /200.html 200`; on other hosts, add a rewrite of every path to `/200.html`. To render pages on a server instead, swap `@sveltejs/adapter-static` for another adapter in `vite.config.ts` and remove `ssr = false` from `src/routes/+layout.ts` (move the `localStorage` backend behind a real API first).

## Before you ship it

- **Replace `src/lib/api`** with calls to your backend. The demo account, the password hashing and the session in `localStorage` are there only so the starter runs on its own: real sign-in belongs on a server.
- **Keep sanitizing post HTML** wherever you show it, on the server as well if other clients read it.
- **Replace the sample data** in `src/lib/api` and the landing page copy in `src/lib/content.ts`.
