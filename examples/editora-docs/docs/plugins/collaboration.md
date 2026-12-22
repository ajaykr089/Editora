---
title: Collaboration Plugin
description: Real-time collaboration for the Editora editor. Several people edit one document at once through Yjs and a y-websocket server you run, such as @editora/collab-server, with live presence and editor, reviewer and viewer roles.
keywords: [editora, plugins, collaboration, real-time, realtime, multiplayer, co-authoring, yjs, y-websocket, websocket, rich text editor]
---

# Collaboration Plugin

Several people edit the same document at once, and each person's changes appear for the others as they type. The plugin syncs the document with [Yjs](https://yjs.dev) through a y-websocket server that you run. A bar above the editor shows the connection status and who else is in the document.

Editora has no cloud service. The document goes only to the server you name.

## Installation and Import

```ts
import { CollaborationPlugin } from "@editora/plugins/enterprise";
// or: import { CollaborationPlugin } from "@editora/plugins/collaboration";
// or: import { CollaborationPlugin } from "@editora/plugins";
```

Yjs and the y-websocket client are bundled into the plugin, so there's nothing else to install in the browser.

## Usage

```tsx
import { EditoraEditor } from "@editora/react";
import { BoldPlugin, HistoryPlugin } from "@editora/plugins/lite";
import { CollaborationPlugin } from "@editora/plugins/enterprise";

const plugins = [
  BoldPlugin(),
  HistoryPlugin(),
  CollaborationPlugin({
    websocketUrl: "wss://collab.example.com", // your server
    roomName: "doc-42",                       // everyone editing this document uses the same room
    userName: "Priya Shah",
    userColor: "#2563eb",
  }),
];

export function Editor() {
  return <EditoraEditor plugins={plugins} />;
}
```

With the web component, name it in `plugins` and configure it with `setConfig`:

```html
<editora-editor plugins="bold history collaboration"></editora-editor>
<script type="module">
  const editor = document.querySelector("editora-editor");
  await editor.setConfig({
    pluginConfig: {
      collaboration: { websocketUrl: "wss://collab.example.com", roomName: "doc-42", userName: "Priya Shah" },
    },
  });
</script>
```

Collaboration isn't in the web component's default set of plugins. Name it in `plugins`.

:::warning The plugin connects only to a server you give it
Without a `websocketUrl` or a `provider`, the plugin stays off and logs a warning.

For a throwaway demo, `allowPublicDemoServer: true` syncs through the public Yjs demo server instead. Anyone who knows the room name can read and edit the document there, so give such a demo a long, unguessable `roomName`.
:::

## The server

Any y-websocket server works. [`@editora/collab-server`](https://github.com/ajaykr089/Editora/blob/main/packages/collab-server/README.md) is Editora's own. It adds:

- sign-in with a token your backend signs
- roles checked on every change
- documents kept on disk or in Postgres
- metrics, and a Docker image

```bash
EDITORA_COLLAB_SECRET=... DATA_DIR=./collab-data npx editora-collab-server --port 1234
```

Then give the plugin a token, as a string or as a function that fetches one. The plugin calls the function again whenever the token runs out:

```ts
CollaborationPlugin({
  websocketUrl: "wss://collab.example.com",
  roomName: "doc-42",
  userName: "Priya Shah",
  token: () => fetch("/api/collab-token?doc=42").then((r) => r.text()),
});
```

The token goes in the WebSocket handshake, not the URL, so proxies and access logs don't record it.

## Roles

| Role | In the editor | On `@editora/collab-server` |
| --- | --- | --- |
| `editor` | Edits freely | May make any change |
| `reviewer` | Edits are suggestions (load the [track changes plugin](./track-changes.md) with `role: 'reviewer'`) | May only suggest |
| `viewer` | Read-only | May not change anything |

The role comes from the token's `role` claim, or the `role` option, and defaults to `editor`. In the browser it only shapes the editor; the server enforces it. Reviewers and viewers never write a starting document into an empty room. Only an editor does.

## Options

| Option | Type | What it does |
| --- | --- | --- |
| `websocketUrl` | `string` | Your y-websocket server, such as `wss://collab.example.com`. No default. |
| `roomName` | `string` or `(editorElement) => string` | The room shared by everyone editing this document. Defaults to the editable element's `id`, then `editora-default-room`. Always set it. |
| `userName`, `userColor` | `string` | How this person appears to others. |
| `token` | `string` or `() => string \| Promise<string>` | Sign-in for `@editora/collab-server`, or a server of your own that checks tokens. |
| `tokenTransport` | `'protocol'` (default) or `'query'` | Send the token in the handshake header, or as a `token` query parameter for a server that reads it there. |
| `role` | `'editor' \| 'reviewer' \| 'viewer'` | This client's role when the token doesn't say. |
| `doc`, `provider` | `Y.Doc`, `WebsocketProvider` | Use a Yjs document or provider you already have. |
| `allowPublicDemoServer` | `boolean` | Demos only: sync through the public Yjs demo server when no server is given. |

## Events

These fire on the editor's content element, and bubble:

- **`editora:collaboration-refused`:** the server refused a change, for example one the user's role doesn't allow. The plugin reloads the shared copy. `detail.reason` says why.
- **`editora:collaboration-error`:** the plugin stopped syncing for good, for example because the token doesn't open this room. `detail.code` and `detail.reason` say why. Show the user a message, and stop them from editing.
