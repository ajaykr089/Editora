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

While you compose text with an input method (Japanese, Chinese, Korean, dictation), remote changes to the paragraph you are composing in wait until the composition ends and are then merged with what you typed. Other paragraphs keep updating.

Two people who open the same empty room at the same moment with the same starting content end up with one copy of it, not two: the starting content is written so that identical content gives identical changes.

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

## Running Your Own Sync Server

`y-websocket` ships a runnable server:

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

- **Moving text between blocks can misplace concurrent edits inside it.** Splitting a paragraph with Enter, joining two (Backspace at the start of one), dragging a block somewhere else, or cutting and pasting it re-creates the moved text in its new place. If a collaborator types inside that same text while you are out of sync, their words stay where the old copy was: after Enter, at the end of the first paragraph; after a join or a move, they can be lost. Nothing is repeated, and edits anywhere else, including in the half of a paragraph that stays put, are kept. List indenting and outdenting do not have this problem (see above).
- **Typing at the edge of formatting is a tie.** When one person types exactly at the edge of formatting another person is adding at the same time (typing right before a word someone else is bolding), the new text can end up inside or outside the formatting, depending on which change Yjs orders first. Both sides still agree, and no text is lost or repeated.
- **Different starting content doubles up.** Two people who open the same empty room at the same moment with *different* starting content get both versions, one after the other. Load a document from your server before connecting, or create the room's content in one place.
- **Remote cursor badges can lag.** Remote cursor positions are re-resolved on every change, so a badge can briefly lag behind very fast structural edits; it settles with the next update.

## Browser Support

Works anywhere `contentEditable`, `MutationObserver`, and `WebSocket` are supported - all evergreen browsers.

## Notes

- Public package entry exports `CollaborationPlugin` and its `CollaborationPluginOptions`/`CollaborationUser` types.
- `yjs`, `y-websocket`, and `y-protocols` are real dependencies of this package, not peer dependencies - they ship with it.
