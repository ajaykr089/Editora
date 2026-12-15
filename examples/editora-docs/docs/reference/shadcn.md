---
title: shadcn registry
description: "Install Editora UI components and blocks with the shadcn CLI: npx shadcn@latest add https://editora-ecosystem.netlify.app/r/button.json, or @editora/button with the namespace."
keywords: [shadcn registry, shadcn editora, npx shadcn add, editora components shadcn, react components source, copy components]
---

# shadcn registry

Every Editora UI React component and every block is also a [shadcn](https://ui.shadcn.com/docs/registry) registry
item. If your project already uses the shadcn CLI, you can add Editora components the same way as the others:

```bash
npx shadcn@latest add https://editora-ecosystem.netlify.app/r/button.json
```

Or add the namespace once to `components.json`, then use short names:

```json
{
  "registries": {
    "@editora": "https://editora-ecosystem.netlify.app/r/{name}.json"
  }
}
```

```bash
npx shadcn@latest add @editora/button @editora/data-table @editora/block-login
```

The list of items is at [`/r/registry.json`](https://editora-ecosystem.netlify.app/r/registry.json): the names are the
ones `npx @editora/cli list` shows (`date-picker`, `data-table`, `block-pricing`...).

## What you get

The same files as [`npx @editora/cli add <name> --copy`](./cli.md), made by the same code:

- The React component and the custom element under it, with everything they import, in `editora/` inside your
  components folder (`src/components/editora/react/...` and `.../core/...`). The relative imports between them depend
  on that layout, so keep the folders together.
- The custom elements are renamed `app-*` (`app-button`), so your copy never collides with an installed
  `@editora/ui-core`. The theme tokens keep their `--ui-*` names, so one theme styles both.
- The packages they need (`@editora/icons`, for blocks `@editora/ui-react`) are installed by shadcn.
- No Tailwind needed: the components bring their own styles.

Components that share files (the element base class, the React helpers) ship them with the same content, so adding a
second component skips the files that are already there.

## shadcn or the Editora CLI?

Both write the same code. The Editora CLI also records what it copied in `editora.json`, so
[`editora diff`](./cli.md) can show your edits and upstream changes later, and it can rename elements to another prefix
(`--prefix acme`) or write JavaScript (`--js`). Use shadcn when you want one tool for all your registries.

`dialog` and `alert-dialog` are not in the registry yet, for the same reason `--copy` refuses them: they import the
whole `@editora/ui-core` catalogue. Install them from `@editora/ui-react` instead (`npx @editora/cli add dialog`).
