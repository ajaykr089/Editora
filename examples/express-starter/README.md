# Express + EJS starter with Editora UI

Server-rendered pages for a Node.js app, built with [Editora UI](https://editora-ecosystem.netlify.app/docs/ui-core) web components:

- **Landing page**: hero, features, pricing and FAQ.
- **Sign in and sign up**: plain HTML forms posted to the server, with server-side validation.
- **Admin area**: dashboard with metrics and charts, an orders list with search, a status filter and paging, an order page where the status can be changed, and settings with a password change.
- **Blog**: posts written in the admin area with the [Editora rich text editor](https://editora-ecosystem.netlify.app/docs), kept as drafts or published, and shown on the public `/blog`.

There is no React and no build step. Express renders EJS templates, and the browser loads Editora's components straight from `node_modules`.

## Run it

```bash
npm install
npm start
```

Open http://localhost:3000 and sign in with **demo@example.com** and the password **editora-demo**, or create an account. `npm run dev` restarts the server when you change a file, and `npm test` runs the server tests.

Node.js 18.18 or later.

## How it fits together

```
server.js          Express app: static files, sessions, CSRF check, routes, errors
lib/theme.js       The light and dark theme, written as CSS by the server
lib/session.js     Cookie sessions in memory, CSRF tokens, one-time messages
lib/users.js       Users in memory, passwords hashed with scrypt
lib/data.js        Sample orders and dashboard figures
lib/posts.js       Blog posts in memory
lib/sanitize.js    Cleans the editor's HTML on the server (sanitize-html)
routes/            site.js (landing, blog), auth.js (sign in, sign up, sign out), app.js (admin)
views/             EJS templates; views/partials has the head, headers, footer and app shell
public/js/ui.js    Registers the Editora components, the icons, the theme toggle and confirm dialogs
public/css/site.css  Page layout; colours come from the theme's --ui-* variables
```

**Components without a bundler.** `server.js` serves `@editora/ui-core/dist` at `/vendor/ui-core` and `@editora/icons/dist` at `/vendor/icons`. Each component is its own module: `public/js/ui.js` imports the ones the pages use (`/vendor/ui-core/button.esm.js`, `/vendor/ui-core/chart.esm.js`, ...). Two of them load icons by package name, so the import map in `views/partials/head.ejs` points `@editora/icons` at the served files. To use another component, add its import to `ui.js`.

**Theme from the server.** `lib/theme.js` builds the `--ui-*` variables with `createThemeTokens` and `themeToCss` from `@editora/ui-core/runtime`, which runs in Node. The CSS goes into every page's `<head>`, so colours are right before any script runs. Light is the default, dark follows the system setting, and the toggle stores the visitor's choice in a cookie that the server writes back as `<html data-theme>`. Change the brand colour with `accentPalette` in `lib/theme.js`.

**Forms are normal HTML forms.** Editora's inputs (`ui-input`, `ui-password-field`, `ui-checkbox`, `ui-switch`, `ui-select`) take part in a `<form method="post">` like native inputs, so the server receives their values with no JavaScript of yours. To show a server-side error, render the input with `validation="error" data-error="Your message"` (see `views/partials/field-error.ejs`).

**The editor is a form field too.** `views/app/post-form.ejs` puts `<editora-editor name="body" required>` in a normal form, and the post's HTML arrives as `req.body.body`, like a textarea. The editor's script (`/vendor/core/webcomponent.js`, served from `@editora/core/dist`) is loaded only on that page. An empty editor stops the form with the browser's own "fill in this field" message, a form reset puts the saved post back, and a server-side error is shown with `aria-invalid` and `aria-describedby`, which the editor passes on to its text area.

**Never trust the editor's HTML.** The browser sends whatever it likes, so `lib/sanitize.js` cleans every post with `sanitize-html` before it is stored: an allowlist of tags (paragraphs, headings, lists, quotes, links, tables), only `http`, `https` and `mailto` links, no inline styles except text alignment, and `rel="noopener noreferrer"` on links that open a new tab. The editor's `<b>` and `<i>` are stored as `<strong>` and `<em>`. The post page can then print the stored HTML with `<%- %>`, after `withScrollingTables` puts each table in a region that scrolls sideways on a narrow screen. Change the allowlist there when you turn on more of the editor's toolbar.

**Confirm before destroying.** A form with `data-confirm="Delete this post?"` asks in an Editora alert dialog before it is sent (`data-confirm-when="refunded"` asks only when that value is chosen, and `data-confirm-tone="danger"` marks it as something that cannot be undone). The handler is at the end of `public/js/ui.js`; without JavaScript the form is sent straight away.

**Data from the server.** Charts take their data as JSON attributes (`labels`, `values`, `data`), and the sidebar takes its links as JSON in `items`, so the templates write them straight into the page. `ui-pagination` with `href-template` turns every page number into a real link, so paging is done by the server.

## Security

- Passwords are hashed with scrypt, compared in constant time, and a missing account takes as long to check as a wrong password.
- Sessions use an HTTP-only, `SameSite=Lax` cookie (`Secure` when `NODE_ENV=production`) and get a new id at sign-in and sign-out.
- Every form carries a CSRF token that the server checks.
- Blog post HTML is cleaned on the server before it is stored (see above).
- Changing the password needs the current one and ends every other session of that user.
- After sign-in, `?next=` only ever leads to a page on this site.
- EJS escapes everything written with `<%= %>`.

## Before you ship it

This is a starter, so a few parts are deliberately simple:

- **Users and sessions live in memory** and reset when the server restarts. Replace `lib/users.js` with your database, and keep sessions in a shared store (Redis or your database) if you run more than one server process.
- **Add rate limiting** to `POST /sign-in` and `POST /sign-up`, for example with `express-rate-limit`.
- **Remove the demo account** at the end of `lib/users.js`.
- **Set `NODE_ENV=production`**: cookies become `Secure`, templates and static files are cached.
- **Replace the sample data** in `lib/data.js` and the posts in `lib/posts.js` with your queries.

## Accessibility

The pages were checked with axe in light and dark at desktop and phone widths, with the keyboard (a skip link, focus moving into the page, scrollable tables that take focus), and through Chromium's accessibility tree.

One known axe report is a false positive: on the admin pages axe says the sidebar panel is outside a landmark (`region`). The sidebar's navigation landmark is inside two shadow roots (`ui-layout`, then `ui-sidebar`), which axe does not look through; the accessibility tree shows it as `navigation "App"` with its links.
