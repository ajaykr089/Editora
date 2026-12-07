---
"@editora/cli": patch
---

Fixes to the blocks that `editora add block-…` copies, found while building the starters:

- They no longer break `npm run build` in a new Vite React app: the dashboard, empty state, FAQ, 404 and pricing blocks had unused imports, which the template's TypeScript settings reject. `npm run check:blocks` now checks for them.
- The sign-in and sign-up blocks take the addresses of their links: `signUpHref`, `resetHref`, `signInHref`, `termsHref` and `privacyHref`. They used to be `#signup`-style placeholders. Both blocks also take `errors` to show a server's message under its field.
- In the sign-in block, `providers` chooses which sign-in buttons appear (`[]` for none), and `defaultEmail` fills in the email field.
- The sign-up block passes `terms` to `onSubmit`, and its strength hint no longer calls a short password such as `Ab1!` strong. Messages in both blocks are announced when they appear.
- The 404 block is a section, so it no longer adds a second `<main>` to your page, and it shows its search box only when it has `onSearch`.
- The app shell block has an `actions` slot for header controls. Its drawer closes when you pick a page or press Escape, which puts focus back on the Menu button.
- The settings block's avatar shows the initials of the first and last name.
