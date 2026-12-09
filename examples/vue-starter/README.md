# Vue starter with Editora

A Vue 3 app (Vite, TypeScript, Vue Router) built with [Editora UI](https://editora-ecosystem.netlify.app/docs/ui-core) web components and the Editora rich text editor:

- **Landing page**: hero, features, pricing and FAQ.
- **Blog**: a list of posts and a page for each, written in the admin area.
- **Sign in and sign up**, with field errors and a `?next=` return to the page that asked.
- **Admin area**: dashboard with metrics and charts, orders with search, a status filter and paging (kept in the URL), an order page that changes its status, posts with the rich text editor, a publishing workflow you can edit and test on a post, and settings (profile, password, sample data).

## Run it

```bash
npm install
npm run dev
```

`npm run build` type-checks with `vue-tsc` and builds into `dist/`.

Open http://localhost:5173 and sign in with **demo@example.com** and the password **editora-demo**, or create an account. Node.js 20.19 or later.

## How it fits together

```
src/main.ts           Theme, router and the components every page uses (elements.ts)
src/router.ts         Routes, sign-in guard, page titles, focus after navigation
src/App.vue           Sends Editora's navigate events to the router
src/app-elements.ts   Components only the admin area uses, loaded with it
src/api/              The pretend backend (see below)
src/lib/              Auth state, theme, confirm dialog, form errors, sanitizing
src/components/       Page frames: public pages, sign-in pages, the admin layout
src/pages/            One file per page; pages/app is the admin area
```

**Custom elements in Vue.** `vite.config.ts` tells Vue that `ui-*` and `editora-editor` are custom elements, so it renders them as they are. Values that are not text, such as a chart's data or the sidebar's links, are passed as JSON attributes. Bind `undefined`, not `null`, to remove an attribute.

**A pretend backend.** Everything under `src/api` keeps its data in `localStorage` and answers after a short delay, like a server would. Each function is async and throws `ApiError` with a message and per-field errors, so replacing a file with `fetch` calls to your API leaves the pages unchanged. Settings has a button that puts the sample data back.

**Forms read like native ones.** Editora's fields (`ui-input`, `ui-password-field`, `ui-select`, `ui-switch`, `ui-checkbox`) are form-associated, so `new FormData(form)` reads them, `required` works, and a form reset clears them. A field shows an error with `validation="error"` and `data-error="..."`. After a failed save, focus moves to the first field with an error (`src/lib/form-errors.ts`).

**The editor is a form field too.** `<editora-editor>` takes `name`, `required`, `aria-labelledby`, `aria-describedby` and `aria-invalid` (`@editora/core` 1.5.1); the post editor uses them so a screen reader reads its label and error. The post body is HTML: the blog runs it through DOMPurify (`src/lib/sanitize.ts`) before showing it.

**The publishing workflow.** `src/pages/app/Workflow.vue` shows the checks a post goes through before it is published, in the `<editora-workflow>` element from `@editora/workflow` (listed in `isCustomElement` in `vite.config.ts`), kept in the page's state with `:value.prop` and `@change` and saved a moment after each edit. The step types and the test run live in `src/api/workflow.ts`: a test run walks the steps from the trigger, really checks the chosen post (title length, word count, alt text, link wording, heading levels), takes the Yes or No line at the condition, and shows the result in the builder's run view. Actions only say what they would do. To run it for real, send the graph to your server and run the same steps there.

**Light and dark.** `src/lib/theme.ts` builds the `--ui-*` variables with `createThemeTokens` from `@editora/ui-core/runtime` and writes them before the first render, so there is no flash. Light is the default, dark follows the system, and the toggle stores the visitor's choice. Change the brand colour with `accentPalette` in that file.

**Links go through the router.** Editora's links (sidebar, pagination, link buttons) send a cancelable `navigate` event first; `App.vue` cancels it and hands the address to the router, so moving between pages never reloads.

## Before you ship it

- **Replace `src/api`** with calls to your backend. The demo account, the password hashing and the session in `localStorage` are there only so the starter runs on its own: real sign-in belongs on a server.
- **Keep sanitizing post HTML** wherever you show it, on the server as well if other clients read it.
- **Replace the sample data** in `src/api` and the landing page copy in `src/content.ts`.
