# Editor starter with Editora

A React 19 app (Vite, TypeScript) with the [Editora](https://editora-ecosystem.netlify.app/docs) rich text editor and
nothing else: one page, a toolbar, a word count, and the document kept in the browser's `localStorage`.

Start from here when you want the editor in your own app. For a whole app around it (sign in, an admin area, a blog),
start from the React, Vue, Angular, Svelte or Express starter instead: `npm create editora@latest`.

## Run it

```bash
npm install
npm run dev
```

`npm run build` type-checks and builds into `dist/`.

## Change it

Everything is in `src/App.tsx`:

- **Plugins** decide what the editor can do. Add one from `@editora/plugins/lite` to the `plugins` list, for example
  `TextColorPlugin()` or `FindReplacePlugin()`; the [plugin catalog](https://www.npmjs.com/package/@editora/plugins#plugin-catalog)
  lists them all.
- **Toolbar** picks and orders the buttons: `toolbar.items` is a string of names, with `|` between groups. The names are
  in the [`@editora/react` README](https://www.npmjs.com/package/@editora/react#toolbar-items).
- **Saving**: the editor's value is HTML. `onChange` gets it after every edit; here it goes to `localStorage`. Send it to
  your server instead, and clean it there before you store or show it (for example with `sanitize-html` or DOMPurify).
- **Theme**: `src/main.tsx` imports `@editora/themes/themes/default.css`. For the dark theme, also import
  `@editora/themes/themes/dark.css` and put `data-theme="dark"` on an element around the editor (or on `<html>`). To
  match your design, set the `--rte-*` variables.

## Add more with the Editora CLI

```bash
npx @editora/cli add toast             # notifications
npx @editora/cli add button dialog     # UI components for React
npx @editora/cli list                  # everything you can add
```
