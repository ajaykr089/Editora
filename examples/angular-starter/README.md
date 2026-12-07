# Angular starter with Editora

An Angular 22 app (standalone components, signals, zoneless) built with [Editora UI](https://editora-ecosystem.netlify.app/docs/ui-core) web components and the Editora rich text editor:

- **Landing page**: hero, features, pricing and FAQ.
- **Blog**: a list of posts and a page for each, written in the admin area.
- **Sign in and sign up**, with field errors and a `?next=` return to the page that asked.
- **Admin area**: dashboard with metrics and charts, orders with search, a status filter and paging (kept in the URL), an order page that changes its status, posts with the rich text editor, and settings (profile, password, sample data).

## Run it

```bash
npm install
npm start
```

`npm run build` builds into `dist/`.

Open http://localhost:4200 and sign in with **demo@example.com** and the password **editora-demo**, or create an account. Node.js 20.19 or later.

## How it fits together

```
src/main.ts                  Theme, then the app
src/app/app.config.ts        Router with input binding, page titles, scroll restoration
src/app/app.routes.ts        Routes, lazy pages, sign-in guards
src/app/app.ts               Sends Editora's navigate events to the router, moves focus after navigation
src/app/elements.ts          Components every page uses
src/app/app-elements.ts      Components only the admin area uses, loaded with it
src/app/api/                 The pretend backend (see below)
src/app/lib/                 Auth service and guards, theme, confirm dialog, form errors, sanitizing
src/app/components/          Page frames: public pages, sign-in pages, the admin layout
src/app/pages/               One file per page; pages/app is the admin area
```

**Custom elements in Angular.** Components that use Editora's elements declare `schemas: [CUSTOM_ELEMENTS_SCHEMA]` and set attributes with `[attr.name]`. Values that are not text, such as a chart's data or the sidebar's links, are passed as JSON attributes. Data loads with `resource()`, and route parameters arrive as component inputs.

**A pretend backend.** Everything under `src/app/api` keeps its data in `localStorage` and answers after a short delay, like a server would. Each function is async and throws `ApiError` with a message and per-field errors, so replacing a file with `fetch` calls to your API leaves the pages unchanged. Settings has a button that puts the sample data back.

**Forms read like native ones.** Editora's fields (`ui-input`, `ui-password-field`, `ui-select`, `ui-switch`, `ui-checkbox`) are form-associated, so `new FormData(form)` reads them, `required` works, and a form reset clears them. A field shows an error with `validation="error"` and `data-error="..."`. After a failed save, focus moves to the first field with an error (`src/app/lib/focus-error.ts`).

**The editor is a form field too.** From `@editora/core` 1.5.0, `<editora-editor>` takes `name`, `required`, `aria-describedby` and `aria-invalid`; the post editor uses them to point a screen reader at its error. The post body is HTML: the blog runs it through DOMPurify (`src/app/lib/sanitize.ts`) before showing it.

**Light and dark.** `src/app/lib/theme.ts` builds the `--ui-*` variables with `createThemeTokens` from `@editora/ui-core/runtime` and writes them before the first render, so there is no flash. Light is the default, dark follows the system, and the toggle stores the visitor's choice. Change the brand colour with `accentPalette` in that file.

**Links go through the router.** Editora's links (sidebar, pagination, link buttons) send a cancelable `navigate` event first; `app.ts` cancels it and hands the address to the router, so moving between pages never reloads.

**With `@editora/ui-core` 0.10.2.** Two workarounds in the templates can go once a newer ui-core is out: status badges take their text from `[attr.text]` (text that Angular adds after the badge renders was not shown), and the status selects list their `<option>`s in full rather than with `@for` (options added after `[value]` is set lost the value).

## Before you ship it

- **Replace `src/app/api`** with calls to your backend. The demo account, the password hashing and the session in `localStorage` are there only so the starter runs on its own: real sign-in belongs on a server.
- **Keep sanitizing post HTML** wherever you show it, on the server as well if other clients read it.
- **Replace the sample data** in `src/app/api` and the landing page copy in `src/app/content.ts`.
