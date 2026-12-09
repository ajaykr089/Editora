# React starter with Editora

A React 19 app (Vite, TypeScript, React Router) built with the [Editora UI](https://editora-ecosystem.netlify.app/docs/ui-react) React components, a few copied blocks, and the Editora rich text editor:

- **Landing page**: hero, features, pricing and FAQ.
- **Blog**: a list of posts and a page for each, written in the admin area.
- **Sign in and sign up**, with field errors and a `?next=` return to the page that asked.
- **Admin area**: dashboard with metrics and charts, orders with search, a status filter and paging (kept in the URL), an order page that changes its status, posts with the rich text editor, a publishing workflow you can edit and test on a post, and settings (profile, password, sample data).

## Run it

```bash
npm install
npm run dev
```

`npm run build` type-checks and builds into `dist/`.

Open http://localhost:5173 and sign in with **demo@example.com** and the password **editora-demo**, or create an account. Node.js 20.19 or later.

## How it fits together

```
src/main.tsx                  Theme, then the router and the app
src/App.tsx                   Routes, sign-in guard; sends Editora's links to the router
src/api/                      The pretend backend (see below)
src/lib/                      Auth context, page titles, theme, requests, form errors, sanitizing
src/components/Site.tsx       Public page frame, header, footer, theme toggle
src/components/AppLayout.tsx  The admin layout
src/components/editora/blocks Blocks copied in with the Editora CLI (editora.json records which)
src/pages/                    One file per page; pages/app is the admin area
```

**Components and blocks.** Pages use `@editora/ui-react` (`Button`, `Input`, `Chart`, ...) and `@editora/react`'s `EditoraEditor`. Larger pieces (sign-in, sign-up, pricing, FAQ, the app shell) are blocks copied into `src/components/editora/blocks` with `npx @editora/cli add --copy`; they are your code now, so change them freely.

**A pretend backend.** Everything under `src/api` keeps its data in `localStorage` and answers after a short delay, like a server would. Each function is async and throws `ApiError` with a message and per-field errors, so replacing a file with `fetch` calls to your API leaves the pages unchanged. Settings has a button that puts the sample data back.

**Forms read like native ones.** Editora's fields (`ui-input`, `ui-password-field`, `ui-select`, `ui-switch`, `ui-checkbox`) are form-associated, so `new FormData(form)` reads them, `required` works, and a form reset clears them. A field shows an error with `validation="error"` and `data-error="..."`. After a failed save, focus moves to the first field with an error (`src/lib/form-errors.ts`).

**The editor.** The post editor uses `EditoraEditor` from `@editora/react`, kept in the page's state through `onChange`. The post body is HTML: the blog runs it through DOMPurify (`src/lib/sanitize.ts`) before showing it. `ariaLabelledBy`, `ariaDescribedBy` and `ariaInvalid` (`@editora/react` 1.2) point a screen reader at the editor's label and error message.

**The publishing workflow.** `src/pages/app/Workflow.tsx` shows the checks a post goes through before it is published, in `WorkflowBuilder` from `@editora/workflow/react`, kept in the page's state with `value` and `onChange` and saved a moment after each edit. The step types and the test run live in `src/api/workflow.ts`: a test run walks the steps from the trigger, really checks the chosen post (title length, word count, alt text, link wording, heading levels), takes the Yes or No line at the condition, and shows the result in the builder's run view. Actions only say what they would do. To run it for real, send the graph to your server and run the same steps there.

**Light and dark.** `src/lib/theme.ts` builds the `--ui-*` variables with `createThemeTokens` from `@editora/ui-core/runtime` and writes them before the first render, so there is no flash. Light is the default, dark follows the system, and the toggle stores the visitor's choice. Change the brand colour with `accentPalette` in that file.

**Links go through the router.** Editora's links (sidebar, pagination, link buttons) send a cancelable `navigate` event first; `NavigationProvider` in `App.tsx` cancels it and hands the address to the router, so moving between pages never reloads.

## Before you ship it

- **Replace `src/api`** with calls to your backend. The demo account, the password hashing and the session in `localStorage` are there only so the starter runs on its own: real sign-in belongs on a server.
- **Keep sanitizing post HTML** wherever you show it, on the server as well if other clients read it.
- **Replace the sample data** in `src/api` and the landing page copy in `src/pages/Landing.tsx`.
