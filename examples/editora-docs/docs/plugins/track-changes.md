---
title: Track Changes Plugin
description: Suggestion mode for the Editora editor. Edits are kept as suggestions with their author and time, and can be accepted or rejected one at a time or all at once. Includes editor and reviewer roles.
keywords: [editora, plugins, track changes, suggestions, suggestion mode, redlining, review, accept, reject, rich text editor]
---

# Track Changes Plugin

With track changes on, an edit doesn't change the text directly. It's kept as a suggestion, marked with who made it and when:

- inserted text is underlined in green
- deleted text is struck through in red
- paragraph breaks, formatting and block changes such as headings, lists and table rows are marked too

Anyone with the editor role can then accept or reject each suggestion, or all of them at once. This is often called suggestion mode or redlining.

For a full app with comments as well, see [A React editor with comments and track changes](../tutorials/react-editor-comments-track-changes.md).

## Installation and Import

```ts
import { TrackChangesPlugin } from "@editora/plugins/enterprise";
// or: import { TrackChangesPlugin } from "@editora/plugins/track-changes";
// or: import { TrackChangesPlugin } from "@editora/plugins";
```

## Usage

```tsx
import { EditoraEditor } from "@editora/react";
import { BoldPlugin, HistoryPlugin } from "@editora/plugins/lite";
import { TrackChangesPlugin } from "@editora/plugins/enterprise";

const plugins = [
  BoldPlugin(),
  HistoryPlugin(),
  TrackChangesPlugin({ author: "Priya Shah" }), // the signed-in user's name
];

export function Editor() {
  return <EditoraEditor plugins={plugins} toolbar={{ items: "undo redo | bold | trackchanges" }} />;
}
```

With the web component, name it in `plugins` and set its options with `setConfig`:

```html
<editora-editor plugins="bold history trackChanges"></editora-editor>
<script type="module">
  const editor = document.querySelector("editora-editor");
  await editor.setConfig({ pluginConfig: { trackChanges: { author: "Priya Shah" } } });
</script>
```

The `trackchanges` toolbar item is a group of buttons:

- **Track Changes:** turn tracking on or off.
- **Previous Change** and **Next Change:** move to the previous or next suggestion.
- **Accept All Changes** and **Reject All Changes:** decide every suggestion at once.

Click a suggestion to open a card with its author and time, and to accept or reject just that one.

## Options

| Option | Type | Default | What it does |
| --- | --- | --- | --- |
| `author` | `string` | `'system'` | The name on this user's suggestions. Pass the signed-in user. |
| `enabledByDefault` | `boolean` | `false` | Start with tracking on. It's always on for a reviewer. |
| `includeTimestamp` | `boolean` | `true` | Record the time on each suggestion. |
| `role` | `'editor' \| 'reviewer'` | `'editor'` | What this user may do; see below. |
| `editableSuggestions` | `boolean` | `false` | Leave inserted and deleted text editable in the document. Turn it on where people type with a touch keyboard: it rewrites the word before the caret, and needs to reach it. |

### Roles

- **`editor`:** can turn tracking on and off, and accept or reject any suggestion.
- **`reviewer`:** every edit is tracked, and tracking can't be turned off. A reviewer can withdraw only their own suggestions. Accepting suggestions, and rejecting other people's, is left to an editor.

Roles shape the editor's buttons and commands. They aren't a security boundary: a user can modify the browser. Your server decides who may save what. With [collaboration](./collaboration.md), `@editora/collab-server` also enforces the role on every change.

## Keys

| Keys | Action |
| --- | --- |
| `Mod+Alt+Shift+X` | Turn tracking on or off |

## In the HTML

A suggestion is stored in the document's HTML, so it's saved and loaded with the content:

```html
<span class="rte-track-insert" data-track-change="insert" contenteditable="false"
      data-track-author="Priya Shah" data-track-time="2026-12-16T10:50:16.251Z"> Legal signed off.</span>
```

Deletions use `rte-track-delete` and `data-track-change="delete"`.

## Commands and events

Run these with the editor's `execCommand`, or from your own buttons:

| Command | What it does |
| --- | --- |
| `toggleTrackChanges` | Turn tracking on or off |
| `acceptAllTrackChanges` / `rejectAllTrackChanges` | Decide every suggestion |
| `acceptSelectedTrackChanges` / `rejectSelectedTrackChanges` | Decide the suggestions in the selection |
| `acceptTrackChange` / `rejectTrackChange` | Decide one suggestion: pass its marker element, or it uses the one at the caret |
| `nextTrackChange` / `previousTrackChange` | Move to the next or previous suggestion |

The content element fires these events, and both bubble:

- **`editora:track-changes-toggle`:** when tracking is turned on or off. `detail` has `enabled` and `author`.
- **`editora:track-change-resolved`:** for each suggestion that's accepted or rejected. `detail` has:
  - `action`: `accept` or `reject`
  - `kind`: `insert`, `delete`, `split`, `join`, `format`, `block` or `block-delete`
  - `author`, `time` and `text`
  - `resolvedBy`: who decided it

Use it to keep an audit trail.
