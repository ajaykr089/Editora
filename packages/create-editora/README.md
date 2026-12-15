<h1 align="center">create-editora</h1>

<p align="center">
  Start a new app with Editora in one command: a page with the rich text editor, or a whole React, Vue, Angular,
  Svelte or Express app with sign in, an admin area and a blog.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/create-editora"><img src="https://img.shields.io/npm/v/create-editora.svg" alt="npm version"></a>
  <a href="https://github.com/ajaykr089/Editora/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/create-editora.svg" alt="license"></a>
</p>

```bash
npm create editora@latest
```

It asks for a folder and a starter, copies the starter in, installs it with the package manager you started it with,
and makes a git repository with a first commit. Then:

```bash
cd my-editora-app
npm run dev
```

## The starters

| Starter | What you get |
| --- | --- |
| `editor` | React + Vite, TypeScript: one page with the rich text editor, a toolbar, a word count, and the document saved in the browser. The quickest way to try the editor or to lift it into your own app. |
| `react` | React 19 + Vite + React Router, with [Editora UI](https://www.npmjs.com/package/@editora/ui-react) React components: a landing page, a blog, sign in and sign up, and an admin area (dashboard, orders, posts written in the editor, a publishing workflow, settings). |
| `vue` | The same app in Vue 3 + Vite + Vue Router, with Editora UI web components. |
| `angular` | The same app in Angular (standalone components, signals, zoneless). |
| `svelte` | The same app in Svelte 5 + SvelteKit, as a single-page app. |
| `express` | Express + EJS, rendered on the server: plain HTML forms, sessions, and the editor on the admin pages. |

The app starters keep their data in the browser (or, for Express, in memory), so they run with nothing else set up. Each
README says how to sign in with the demo account and where to plug in a real backend.

## Skip the questions

Give the folder and the starter after the command:

```bash
npm create editora@latest my-app react
pnpm create editora my-app vue
yarn create editora my-app svelte
bun create editora my-app express
```

Options go after `--` with npm (pnpm, yarn and bun pass them on as they are):

```bash
npm create editora@latest my-app -- --template angular --no-git
```

| Option | What it does |
| --- | --- |
| `-t, --template <name>` | The starter, the same as the word after the folder. |
| `--package-manager <pm>` | Install with `npm`, `pnpm`, `yarn` or `bun`. By default it is the one that started create-editora. |
| `--no-install` | Copy the files only, and print the install command. |
| `--no-git` | Do not make a git repository. Inside an existing one it never makes one. |
| `-y, --yes` | Ask nothing: the folder is `my-editora-app` and the starter `editor` unless you name them. |
| `--force` | Write into a folder that is not empty. Files with the same name are replaced; other files are kept. |
| `--list` | Print the starters. |

Without a terminal to ask in (in CI, or with its input piped), it does not guess: name the starter, or it lists them and
exits with status 1. A folder that is not empty is refused unless you add `--force`, and Ctrl+C at a question creates
nothing.

## Then add more

The [Editora CLI](https://www.npmjs.com/package/@editora/cli) adds the rest to the new project:

```bash
npx @editora/cli add toast
npx @editora/cli add data-table date-picker
npx @editora/cli add block-pricing        # copies a page section into src/
npx @editora/cli list                     # everything you can add
```

## Requirements

create-editora runs on Node.js 18 or later. The starters need Node.js 20.19+ or 22.12+ (Vite and Angular do), and it
says so if yours is older.

## License

MIT © [Ajay Kumar](https://github.com/ajaykr089)
