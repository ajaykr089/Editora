# @editora/track-changes

[![Version](https://img.shields.io/npm/v/@editora/track-changes)](https://www.npmjs.com/package/@editora/track-changes)
[![License](https://img.shields.io/npm/l/@editora/track-changes)](https://github.com/ajaykr089/Editora/blob/main/LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Size](https://img.shields.io/bundlephobia/minzip/@editora/track-changes)](https://bundlephobia.com/package/@editora/track-changes)

> [!IMPORTANT]
> **Live Website:** https://docs.editorakit.dev/  
> **Storybook:** https://storybook.editorakit.dev/


Track changes plugin for Editora rich text editor.

## Installation

```bash
npm install @editora/track-changes @editora/core
```

## Usage

```ts
import { EditoraEditor } from '@editora/react';
import { TrackChangesPlugin, BoldPlugin, HistoryPlugin } from '@editora/plugins';

const plugins = [
  BoldPlugin(),
  HistoryPlugin(),
  TrackChangesPlugin({
    author: 'reviewer',
    enabledByDefault: false,
    includeTimestamp: true,
  }),
];
```

### Options

| Option | Default | |
| --- | --- | --- |
| `author` | `'Unknown author'` | Name recorded on each change. |
| `enabledByDefault` | `false` | Start with tracking on. |
| `includeTimestamp` | `true` | Record the time of each change. |
| `role` | `'editor'` | `'editor'` or `'reviewer'`, see [Roles](#roles). |
| `editableSuggestions` | `false` | Leave inserted and deleted text editable in the document. Turn it on where people type with a touch keyboard: it rewrites the word before the caret, and needs to reach it. |

## Web Component Configuration

Use the same options through `pluginConfig`:

```html
<editora-editor id="wc-editor"></editora-editor>
<script>
  const el = document.getElementById('wc-editor');
  el.setConfig({
    plugins: 'bold history trackChanges',
    toolbar: { items: 'bold | trackChanges | undo redo' },
    pluginConfig: {
      trackChanges: {
        author: 'reviewer',
        enabledByDefault: false,
        includeTimestamp: true,
      },
    },
  });
</script>
```

Notes:
- Use plugin name `trackChanges` (aliases `track-changes` / `trackchanges` are accepted for config lookup).
- Toolbar group command is `trackChanges` (group) or `toggleTrackChanges` (single button command).

## Toolbar Behavior

The plugin exposes one grouped toolbar control named **Track Changes** containing:

- `Track Changes` (toggle ON/OFF)
- `Previous Change` / `Next Change`: select the change before or after the caret and open its review card
- `Accept All Changes`
- `Reject All Changes`

A reviewer's toolbar has only `Previous Change` and `Next Change`.

## Reviewing one change

Clicking a change opens a card with who made it, when, what it inserted or deleted (or that it added or removed a paragraph break), and **Accept** / **Reject** buttons for that change alone. `Previous Change` / `Next Change` open the same card from the keyboard, with focus on its first button; Escape closes it and returns to the text. The card opens whether or not tracking is on. In a read-only editor it shows who changed what, without buttons.

A change inside another one (someone deleted text that held another reviewer's insertion) is decided on its own: rejecting the deletion brings the insertion back as it was, still waiting for its own decision.

## Roles

- `editor` (default): turns tracking on and off, accepts and rejects any change.
- `reviewer`: every edit is tracked and tracking cannot be turned off. A reviewer can withdraw their own suggestions; accepting, and rejecting other people's, is left to an editor. The card shows **Withdraw** on a reviewer's own change and no buttons on others'.

Roles shape the editor's UI and commands. They are not a security boundary on their own: anyone can change code running in their browser. For enforced roles, sync through [`@editora/collab-server`](../../collab-server). It refuses any change a reviewer makes outside these rules. With it, set `author` to the `name` in the user's token: the server only lets a reviewer add or withdraw suggestions under their own name.

If you use a custom toolbar string, include `trackChanges` (or `toggleTrackChanges`) to render this group.

## How Users See ON/OFF

When `Track Changes` is ON:

- The toggle button gets active state (`.active`, `data-active="true"`, `aria-pressed="true"`).
- Button title changes to `Track Changes (On)`.
- Editor content gets `data-track-changes="true"`.

When OFF:

- Active state is removed (`data-active="false"`, `aria-pressed="false"`).
- Button title becomes `Track Changes (Off)`.
- `data-track-changes` is removed from content root.

The plugin also emits:

- `editora:track-changes-toggle` with detail `{ enabled, author }`

## Commands

- `toggleTrackChanges`
- `acceptAllTrackChanges`
- `rejectAllTrackChanges`
- `acceptSelectedTrackChanges`
- `rejectSelectedTrackChanges`
- `acceptTrackChange` / `rejectTrackChange`: one change; pass its marker element as the value, or leave it out for the change at the caret
- `nextTrackChange` / `previousTrackChange`

Each decided change fires `editora:track-change-resolved` on the content element, with detail `{ action, kind, author, time, text, resolvedBy }`, for an audit trail.

## Notes

- Delete operations are preserved as tracked deletions.
- Typing, paste, drag and drop, spelling and autocorrect replacements, and IME composition (Chinese, Japanese, Korean, dictation) are tracked as insertions. A paste goes through the editor's own paste handling first (cleaning, sanitizing), then what it added is marked; one Undo takes it back.
- Paragraph breaks are changes too. Enter marks the new break, and Backspace at the start of a paragraph (or Delete at the end of the one before) marks the break between them removed, with the caret moving before it, as in Word. Each shows as a ¶ (`span.rte-track-para`, `data-track-change="split"` or `"join"`) at the start of the second paragraph. Rejecting an added break, or accepting a removed one, joins the two paragraphs. Backspace right after your own Enter simply takes the break back.
- Shift+Enter inserts a line break, marked inserted, in every browser.
- Changes are markup in the document (`span.rte-track-insert` / `span.rte-track-delete` / `span.rte-track-para` with `data-track-author` and `data-track-time`), not positions stored next to it, so they move with their text as the document around them changes.
- Deleting marks content deleted where it stands: a deletion across paragraphs stays inside each paragraph, and formatting is kept. Your own pending insertion is removed outright; another reviewer's insertion or deletion keeps its author.
- Text typed next to another reviewer's change becomes a change of its own.
- A deletion across paragraphs also marks the breaks between them removed; accepting all of it leaves one paragraph.
- What toolbar commands and shortcuts change is tracked too:
  - Formatting (bold, italic, underline, links, colours, font, clear formatting) is wrapped in `span.rte-track-format` (`data-track-change="format"`), shown with a dotted underline. The card names it, for example "Formatting: added bold".
  - Block changes (headings, lists, alignment, quotes, code blocks, table rows and columns, inserted tables, images and horizontal lines) mark the blocks with `data-track-change="block"` (or `"block-delete"` for a block that was removed), shown as a bar beside them.
  - A command that changes the text itself (a case change, an inserted symbol or emoji) is marked as a deletion and an insertion.
  - The earlier markup is kept in `data-track-before` on the first marker of each change, and the markers from one command share `data-track-group`: they are accepted or rejected together. Rejecting puts the earlier markup back (parsed inertly, with scripts, event handlers and unsafe URLs removed) and keeps suggestions made in the same text since. Formatting put back as it was leaves no change.
  - These markers are plain attributes on the document's own elements, so they are saved with it like the other changes.
- Enter in a table cell, preformatted text, a caption or a definition list inserts a line break, marked inserted.
- Accept/reject integrates with `recordDomTransaction` when history plugin is available.

## Verification Steps (Recommended)

1. Enable the toggle.
2. Type text: inserted text should be marked as tracked insertion.
3. Delete selected text: removed content should appear as tracked deletion marker.
4. Click `Accept All Changes`: insertions become normal text and deletions are removed.
5. Add new tracked changes again.
6. Click `Reject All Changes`: insertions are removed and deletions are restored.
7. Toggle OFF.
8. Type and delete again: changes should apply directly with no new track markers.
9. Toggle ON again and confirm tracking resumes.
