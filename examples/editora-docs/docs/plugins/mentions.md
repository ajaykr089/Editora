---
title: Mentions Plugin
description: "@mentions for the Editora editor. Type @ and pick a person from a list, from your own search function, or from your API. Each mention is stored with the person's id."
keywords: [editora, plugins, mentions, at mentions, tag people, autocomplete, rich text editor]
---

# Mentions Plugin

Type `@` and a few letters, and a list of matching people opens under the caret. Pick one with the mouse, or with the arrow keys and Enter. The mention goes in as a single unit, which is deleted as a whole and carries the person's id. Your app can then notify the person or link to them.

## Installation and Import

```ts
import { MentionPlugin } from "@editora/plugins/enterprise";
// or: import { MentionPlugin } from "@editora/plugins/mentions";
// or: import { MentionPlugin } from "@editora/plugins";
```

## Usage

Give it your people. Without `items`, `search` or `api`, it offers three built-in sample names, which are only for trying it out.

```tsx
import { EditoraEditor } from "@editora/react";
import { HistoryPlugin } from "@editora/plugins/lite";
import { MentionPlugin } from "@editora/plugins/enterprise";

const plugins = [
  HistoryPlugin(),
  MentionPlugin({
    items: [
      { id: "u_102", label: "Priya Shah", meta: "priya@example.com" },
      { id: "u_215", label: "Diego Alvarez", meta: "Design" },
    ],
  }),
];

export function Editor() {
  return <EditoraEditor plugins={plugins} toolbar={{ items: "undo redo | mention" }} />;
}
```

With the web component:

```html
<editora-editor plugins="history mentions"></editora-editor>
<script type="module">
  const editor = document.querySelector("editora-editor");
  await editor.setConfig({
    pluginConfig: { mentions: { items: [{ id: "u_102", label: "Priya Shah" }] } },
  });
</script>
```

The `mention` toolbar button opens the list at the caret, for people who don't know to type `@`.

## Where the people come from

The plugin uses the first of these that you give it:

1. **`search(query, trigger)`:** your own function. It returns the matching people, or a promise of them. Use it when you already have the data in the page, or a client of your own.
2. **`api`:** the plugin calls your endpoint as the user types. It waits for a 180 ms pause first, and cancels a request that's no longer needed.
3. **`items`:** a fixed list. The plugin matches the query against each person's `label` and `id`.

Each person is a `MentionItem`:

```ts
interface MentionItem {
  id: string;     // stored in the document
  label: string;  // shown in the list, and in the mention as "@label"
  value?: string; // the mention's text instead of "@label"
  meta?: string;  // a second line in the list, such as an email or a team
}
```

### From an API

```ts
MentionPlugin({
  api: {
    url: "/api/people",      // GET /api/people?q=pri&trigger=@&limit=8
    headers: { Authorization: `Bearer ${token}` },
    responsePath: "data.people", // where the list is in the JSON; leave it out for a plain array
  },
});
```

By default each result is read from its `id` (or `value` or `key`), `label` (or `name`) and `meta`. Use `mapItem(raw)` for any other shape, or `transformResponse(response)` to build the whole list yourself.

Other `api` settings:

- `method` and `body`, for a POST
- `queryParam`, `triggerParam` and `limitParam`: the parameter names, by default `q`, `trigger` and `limit`
- `staticParams`, sent with every request
- `credentials`, `debounceMs`, `timeoutMs` and `onError`
- `buildRequest(context)`, to build the request yourself

## Options

| Option | Default | What it does |
| --- | --- | --- |
| `triggerChars` | `['@']` | Characters that open the list. Use `['@', '#']` for people and tags, and check the `trigger` passed to `search`. |
| `minChars` | `1` | Letters to type after the trigger before searching. |
| `maxQueryLength` | `32` | Stop looking for a mention after this many characters. |
| `maxSuggestions` | `8` | Most people shown at once. |
| `insertSpaceAfterMention` | `true` | Add a space after the mention, so typing continues as normal. |
| `itemRenderer(item, query)` | | HTML for one row of the list, instead of the label and meta. Escape what you put in it. |
| `emptyStateText`, `noResultsText`, `loadingText` | | The list's messages, for other languages. |

## Keys

| Keys | Where | Action |
| --- | --- | --- |
| `↑` / `↓` | List open | Move through the people |
| `Enter` or `Tab` | List open | Insert the highlighted person |
| `Esc` | List open | Close the list. It stays closed for that `@`. |

## In the HTML

A mention is a span that can't be edited inside and is deleted as a whole:

```html
<span class="rte-mention" data-mention="true" data-mention-id="u_102" contenteditable="false">@Priya Shah</span>
```

To notify people when a document is saved, read the `data-mention-id` values from the HTML on your server. Don't take them from the browser: a user can modify what the browser sends.
