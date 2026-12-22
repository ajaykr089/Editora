# @editora/collaboration

[![Version](https://img.shields.io/npm/v/@editora/collaboration)](https://www.npmjs.com/package/@editora/collaboration)
[![License](https://img.shields.io/npm/l/@editora/collaboration)](https://github.com/ajaykr089/Editora/blob/main/LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Size](https://img.shields.io/bundlephobia/minzip/@editora/collaboration)](https://bundlephobia.com/package/@editora/collaboration)

> [!IMPORTANT]
> **Live Website:** https://docs.editorakit.dev/
> **Storybook:** https://storybook.editorakit.dev/

Real-time collaborative editing for Editora, backed by [Yjs](https://docs.yjs.dev/) CRDT sync and awareness-based presence.

## What It Does

- Syncs a contentEditable editor's content across every connected client in real time, using Yjs's conflict-free merging so concurrent edits from different people never overwrite each other.
- Shows who else is editing: connected-peer avatars and live, labeled remote cursors/selections rendered directly over the editor.
- Ships collaborative undo/redo (`Cmd/Ctrl+Z` / `Cmd/Ctrl+Shift+Z`) - each person only undoes their own edits, never a peer's.
- Works with any `y-websocket`-compatible sync server, or a provider you construct yourself (`y-webrtc`, a custom transport, etc.).

## How It Works

`@editora/core`'s live edit path is raw `contentEditable` HTML - there's no structured document model in the editor to bind a CRDT to the way `y-prosemirror` binds one to ProseMirror's document tree. This plugin instead mirrors the editor's DOM into a `Y.XmlFragment`:

- **Blocks** (paragraphs, headings, quotes, list items, table cells) are `Y.XmlElement`s. The text of a block is one `Y.XmlText`, and the formatting inside it (bold, italic, links, spans with classes or styles, tracked-change markers) is stored as formatting attributes on that text, the way `y-prosemirror` and Quill deltas store marks. Other inline elements (line breaks, images, mentions, formulas) are embedded in the text.
- **Lists**, nested ones included, are stored as one flat sequence of items, each with its depth. Indenting or outdenting an item, or pressing Enter in an item that holds a sublist, changes an item's depth instead of moving it to another list.
- **Changing a block's type** (a paragraph into a heading or a quote) records the new type on the same shared element instead of replacing it.
- **Widgets that are not editable in place** (`contenteditable="false"`) are mirrored node for node, so their markup survives exactly; their editable parts (a figure caption) are stored as text like any other block.

Local DOM mutations are reconciled into the fragment as text diffs and format operations. Blocks, list items and table rows are matched by their content, not their position, so a paragraph added or removed above another does not make the editor rewrite the paragraphs after it. Remote updates are reconciled back onto the DOM, and your caret stays on the same character: a remote edit in the paragraph you are typing in shifts it along with the text, and a paragraph or list item that moves takes it along.

Because Yjs has no "move", none of these edits moves a shared node: each one changes text, formatting or an attribute, so whatever a collaborator does at the same time in the same place survives the merge. For example:

- "The fox ran." bolded at "The" on one side and "ran" italicised on the other merges as "**The** fox *ran*." on both.
- One person turns a paragraph into a heading while another types into it: the heading keeps the new words.
- One person indents a list item while another types into it or into its sublist: the indented item keeps both.
- Tracked-change suggestions made at the same time merge the same way.

### Moving text while someone types in it

Splitting a paragraph with Enter, joining two with Backspace, dragging text to another block, or cutting and pasting it re-creates the moved text in its new place: Yjs has no "move". On its own, a collaborator's words typed into that text at the same time would stay at the old place, or vanish with a joined paragraph. So every move is also written to a small shared log, together with what its author had seen. When the move reaches the person whose words it missed, their editor carries those words, their deletions and their formatting over to the new copy, in one change that every other client then receives. Only that person makes the repair, so it happens once. The same applies when:

- two people move the same text at the same time: one copy stays, and whatever was typed into the other goes over to it;
- two people press Enter in the same paragraph at different places at the same moment: both splits stay ("one two three four" split after "two" and after "three" gives "one two", "three", "four"). Yjs places two paragraphs added at the same spot by client id, so whoever made the one that belongs first moves it in front;
- text is moved into a paragraph someone else removes at the same time: the repair waits for that paragraph's text to land somewhere;
- you undo words a repair moved: the undo removes them in their new place.

Your caret goes with the moved text too.

### Typing at the edge of formatting

Text typed right before or after words someone is formatting at the same moment keeps the formatting it was typed with, on both screens: "red " typed before "fox" while someone bolds "fox" stays plain, and "es" typed at the end of a bold word whose bold someone removes stays bold. Text typed strictly inside the formatted words takes the new formatting, since the formatter selected around it. The typist's editor decides, once, and everyone receives the result.

While you compose text with an input method (Japanese, Chinese, Korean, dictation), remote changes to the paragraph you are composing in wait until the composition ends and are then merged with what you typed. Other paragraphs keep updating.

Two people who open the same empty room at the same moment end up with one starting content, not two. Identical content is written so that it gives identical changes, which Yjs keeps once. When the contents differ, every client keeps the same one (the one whose content hash is lowest) and removes the other.

### Documents saved by earlier versions

Versions before 0.2.0 stored every inline element as its own `Y.XmlElement`, and nested lists as lists inside list items. Those documents load and render unchanged, and no migration step is needed. A paragraph or list stored that way keeps its old shape while edits only change its text, so concurrent typing in it still merges. It is rewritten in the new shape the first time someone changes its formatting or structure.

Everyone in a room should run 0.2.0 or later. An older client shows a paragraph stored in the new shape as its markup (`<b>The</b> fox`) instead of formatted text, and shows a nested list as one flat list. Its edits to those paragraphs can garble them. Each client announces its document format, and a client that sees a peer without it logs a warning once.

Remote cursors are broadcast through Yjs's awareness protocol as a child-index path to the block plus a character offset in it (and, for older clients, a child-index path into the DOM), then resolved back into a `Range` on each receiving client to position a caret and, for an active selection, a highlighted region.

## Installation

```bash
npm install @editora/collaboration
```

Or bundle install:

```bash
npm install @editora/plugins
```

## Usage

```ts
import { CollaborationPlugin } from "@editora/collaboration";

const plugins = [
  CollaborationPlugin({
    websocketUrl: "wss://your-sync-server.example.com",
    roomName: "document-42",
    userName: "Ava",
    userColor: "#f97316",
  }),
];
```

Or declaratively through the web component:

```html
<editora-editor></editora-editor>
<script>
  const editor = document.querySelector("editora-editor");
  editor.jsConfig = {
    plugins: ["collaboration"],
    pluginConfig: {
      collaboration: {
        websocketUrl: "wss://your-sync-server.example.com",
        roomName: "document-42",
        userName: "Ava",
      },
    },
  };
</script>
```

The plugin connects to nothing until you tell it where to: pass `websocketUrl` (your own y-websocket server) or a `provider`. Without one of them it stays off and logs a warning, so listing `collaboration` in `plugins` can never send a document anywhere by itself. See [Running Your Own Sync Server](#running-your-own-sync-server).

### Options

| Option         | Type                                          | Default                              | Description                                                                 |
| -------------- | ---------------------------------------------- | ------------------------------------- | ----------------------------------------------------------------------------- |
| `websocketUrl` | `string`                                       | none                                  | y-websocket server URL of your own server. Required unless you pass a `provider` or `allowPublicDemoServer`; without one of them the plugin does not connect. |
| `allowPublicDemoServer` | `boolean`                           | `false`                               | Set to `true` to sync through Yjs's public demo server (`wss://demos.yjs.dev`) when you give no `websocketUrl` or `provider`. Anyone who knows the room name can read and edit the document there: for demos only. The plugin logs a warning when it is used. |
| `roomName`     | `string \| (el: HTMLElement) => string`        | the editable element's `id`, else `editora-default-room` | Room shared by every client editing the same document.                       |
| `userName`     | `string`                                       | a random guest name                   | Shown on this client's presence avatar and remote cursor label.              |
| `userColor`    | `string`                                       | a random palette color                | Color used for this client's cursor and avatar.                              |
| `doc`          | `Y.Doc`                                        | created internally                    | Supply your own `Y.Doc` instead of letting the plugin create one.            |
| `provider`     | `WebsocketProvider`                            | created internally                    | Supply your own provider (e.g. pre-connected, or a different transport) instead of letting the plugin create one. |
| `token`        | `string \| () => string \| Promise<string>`     | none                                  | Sign-in token for a server that checks permissions ([`@editora/collab-server`](../../collab-server)). A function is called again when the server says the token has run out. |
| `role`         | `'editor' \| 'reviewer' \| 'viewer'`              | read from `token`, else `editor`      | Only needed without a token, for a server that checks roles another way. |
| `tokenTransport` | `'protocol' \| 'query'`                        | `'protocol'`                          | How the token reaches the server: in the handshake's `Sec-WebSocket-Protocol` header (kept out of URLs and access logs; the server must answer `editora-collab`), or as the `token` query parameter for a server of your own that reads it there. |

## Permissions: editors, reviewers and viewers

[`@editora/collab-server`](../../collab-server) is a sync server that enforces who may do what. Your backend signs a short-lived token for each person, naming their room and role. The server checks every change against that role before anyone else sees it. Editors may change anything. Reviewers may only suggest (tracked changes in their own name) and comment. Viewers only read.

```js
editor.setConfig({
  pluginConfig: {
    collaboration: {
      websocketUrl: "wss://collab.example.com",
      roomName: "doc-123",
      token: () => fetch("/api/collab-token?doc=123").then((r) => r.text()),
      userName: "Rita",
    },
    // A reviewer suggests: track changes in their own name, the token's `name`.
    trackChanges: { role: "reviewer", author: "Rita" },
  },
});
```

With a token, the plugin takes the role from it. A viewer's editor is read-only. Reviewers and viewers never write starting content into an empty room. When the server refuses a change, the editor drops it and reloads the shared copy. It also fires:

| Event | `detail` | When |
| --- | --- | --- |
| `editora:collaboration-refused` | `{ reason }` | The server refused a change (close code 4409). The editor reloads, at most three times a minute. |
| `editora:collaboration-error` | `{ code, reason }` | The plugin stopped: bad token (4401, when `token` is a string or a new token is refused too), wrong room (4403), too large (4413), room full (4429), or refused too often. |

Both events bubble from the editable element.

## Running Your Own Sync Server

[`@editora/collab-server`](../../collab-server) runs with one command and checks permissions (see above):

```bash
EDITORA_COLLAB_SECRET=... npx editora-collab-server
```

Without permissions, plain `y-websocket` also works. It ships a runnable server:

```bash
npx y-websocket
```

Point `websocketUrl` at it, for example `ws://localhost:1234` while you develop. For production, run it behind TLS. Yjs updates are CRDT operations, not the document itself - the server only relays and (optionally) persists them.

## Upgrading: the public demo server is now opt-in

Earlier versions synced through `wss://demos.yjs.dev` whenever no `websocketUrl` was given, and `<editora-editor>` without a `plugins` attribute loaded this plugin along with every other one. A page using that basic setup sent its document to a public server, in a room named `editora-default-room` (the web component gives its editable element no `id`, so there was nothing else to name the room after). Every such page, on every site, shared that one room: anyone who knew the name could read and edit the document, and a page that joined the room replaced its own starting content with whatever the room held.

Now the plugin does nothing until a server is configured, and `<editora-editor>` leaves it out of the default plugin set (name it in `plugins`, or configure it under `pluginConfig`, to use it). If you relied on the old behaviour for a demo, opt in:

```html
<editora-editor plugins="bold italic collaboration"></editora-editor>
<script>
  document.querySelector("editora-editor").jsConfig = {
    pluginConfig: {
      collaboration: { allowPublicDemoServer: true, roomName: "demo-7f3a91c2e5" },
    },
  };
</script>
```

Give a demo room a long, unguessable `roomName`, and never put a document you mind strangers reading on the public server.

## Limitations

The repairs above are made by an editor that has seen both edits. A few cases have no such editor, and no client-side code can fix them:

- **The typist leaves at the wrong moment.** If you type into text a collaborator is moving and close the page after your words reached the server but before their move reached you, nobody is left to carry your words over. After Enter they stay at the end of the first half; after a join they are lost. The window is about one network round trip: if you were offline, the move arrives as soon as you reconnect and the repair happens then. Another client cannot do the repair for you: a repair is a new insertion, and two clients making it would show the words twice. The same holds for two paragraphs split off one paragraph at once: if the author of the one that belongs first leaves before seeing the other, the two stay in client-id order.
- **Mixes of many edits are checked by randomized runs, not proven.** Four edits (splits, joins, typing, deleting, bold) split between two people out of sync, in 40,000 random orders, all end with the expected text, and both screens agree. A combination none of those runs hit could still end slightly wrong.
- **Clients older than 0.2.0 write no move log**, so their moves merge the old way. Everyone in a room should update (see above).
- **Different starting content: the content that is removed takes its edits with it.** If you open an empty room, start typing at once, and a collaborator's different starting content arrives and wins, your typing goes with your starting content. Two different documents cannot be merged into one meaningfully; load the document from your server before connecting, or create the room's content in one place.
- **Remote cursor badges can lag.** Remote cursor positions are re-resolved on every change, so a badge can briefly lag behind very fast structural edits; it settles with the next update.

## Browser Support

Works anywhere `contentEditable`, `MutationObserver`, and `WebSocket` are supported - all evergreen browsers.

## Notes

- Public package entry exports `CollaborationPlugin` and its `CollaborationPluginOptions`/`CollaborationUser` types.
- `yjs`, `y-websocket`, and `y-protocols` are real dependencies of this package, not peer dependencies - they ship with it.
