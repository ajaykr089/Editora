---
title: create-editora
description: "Start a new app with Editora in one command: npm create editora@latest makes a rich text editor page, or a whole React, Vue, Angular, Svelte or Express app."
keywords: [npm create editora, create-editora, editora starter, react rich text editor starter, vue starter, angular starter, svelte starter, express starter]
---

# create-editora

`create-editora` starts a new project with Editora already set up. It asks for a folder and a starter, copies the
starter in, installs it with the package manager you ran it with, and makes a git repository with a first commit.

```bash
npm create editora@latest
```

```text
Project folder (my-editora-app):

Which starter?
  1  Rich text editor   editor   React + Vite: one page with the editor, saved in the browser
  2  React app          react    React + Vite: landing page, sign in, admin area, blog with the editor
  3  Vue app            vue      Vue 3 + Vite: the same app with Editora web components
  4  Angular app        angular  Angular (standalone, signals): the same app with Editora web components
  5  Svelte app         svelte   Svelte 5 + SvelteKit: the same app with Editora web components
  6  Express app        express  Express + EJS, rendered on the server, with Editora web components
Starter (1):
```

Then:

```bash
cd my-editora-app
npm run dev
```

## The starters

| Starter | What you get |
| --- | --- |
| `editor` | React + Vite, TypeScript: one page with the rich text editor, a toolbar, a word count, and the document saved in the browser. |
| `react` | React 19 + Vite + React Router with the Editora UI React components: a landing page, a blog, sign in and sign up, and an admin area with a dashboard, orders, posts written in the editor, a publishing workflow and settings. |
| `vue` | The same app in Vue 3 + Vite + Vue Router, with Editora UI web components. |
| `angular` | The same app in Angular (standalone components, signals, zoneless). |
| `svelte` | The same app in Svelte 5 + SvelteKit, as a single-page app. |
| `express` | Express + EJS, rendered on the server: HTML forms, sessions, and the editor on the admin pages. |

The app starters keep their data in the browser (Express: in memory), so they run with nothing else set up. Each one's
README says how to sign in with the demo account and where to connect a real backend.

## Without the questions

```bash
npm create editora@latest my-app react
pnpm create editora my-app vue
yarn create editora my-app svelte
bun create editora my-app express
```

With npm, options go after `--`:

```bash
npm create editora@latest my-app -- --template angular --no-git
```

| Option | What it does |
| --- | --- |
| `-t, --template <name>` | The starter, the same as the word after the folder. |
| `--package-manager <pm>` | Install with `npm`, `pnpm`, `yarn` or `bun`. By default it is the one that started create-editora. |
| `--no-install` | Copy the files only, and print the install command. |
| `--no-git` | Do not make a git repository (it never makes one inside an existing repository). |
| `-y, --yes` | Ask nothing: the folder is `my-editora-app` and the starter `editor` unless you name them. |
| `--force` | Write into a folder that is not empty. Files with the same name are replaced; others are kept. |
| `--list` | Print the starters. |

In CI, or with its input piped, it does not guess: name the starter, or it lists them and exits with status 1. A
folder that is not empty is refused unless you add `--force`, and Ctrl+C at a question creates nothing.

## Then add more

The [Editora CLI](./cli.md) adds packages, components and blocks to the new project:

```bash
npx @editora/cli add toast
npx @editora/cli add block-pricing
```

The starters need Node.js 20.19+ or 22.12+ (Vite and Angular do); create-editora itself runs on Node.js 18 and says so
when yours is older.
