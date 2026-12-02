---
title: "Writing replay and authorship history for rich text editors"
sidebar_label: Writing replay and authorship
sidebar_position: 9
description: "Record how a document was written and replay it later: see which text was typed, pasted (and from which app) or written by AI, play the writing back on a timeline, and export a record a server can verify. Works with Editora, React or any contenteditable editor."
keywords:
  [
    editor history replay,
    document edit history,
    writing replay,
    replay typing,
    authorship tracking,
    ai text disclosure,
    detect pasted text,
    editor change history,
  ]
---

# Writing replay and authorship history

`@editora/authorship` records the history of a document as it is written: which parts were typed (and by whom), pasted (and from which app), written by AI (and by which model) or added by a collaborator. Later anyone with the record can **replay the writing**, see the origin of every sentence, and export a record that a server can check was not changed.

It is free and MIT licensed, has no dependencies, and works with the Editora editor, React, or any `contenteditable` editor. Your HTML is never changed: the history is a separate record you save next to the content.

This is a history of **how the document was written**. For undo and redo while editing, see the [History plugin](../plugins/history).

## Who uses it

- **Schools and course platforms**, to see how an essay was written, not just the final text.
- **Publishers, newsrooms and marketing teams**, to label AI-written content honestly.
- **Teams**, to know which parts of a contract or report came from where before they sign it off.

## Try it

Type a few words, paste something, then press **Authorship** in the toolbar. The panel shows the share of the text from each origin; **Replay writing** plays it back.

```tsx live
function AuthorshipDemo() {
  const plugins = React.useMemo(
    () => [BoldPlugin(), ItalicPlugin(), HistoryPlugin(), AuthorshipPlugin({ author: "You" })],
    [],
  );

  return (
    <EditoraEditor
      plugins={plugins}
      toolbar={{ items: ["undo", "redo", "bold", "italic", "toggleAuthorship"] }}
      defaultValue="<p>This sentence was here before recording started. Type or paste below it.</p><p></p>"
    />
  );
}
```

In React, recording starts the first time the editor is focused or edited. While it records, the toolbar button shows a red dot.

## Install

```bash
npm i @editora/authorship
```

### With React

```tsx
import { EditoraEditor } from "@editora/react";
import { BoldPlugin, ItalicPlugin, HistoryPlugin } from "@editora/plugins/lite";
import { AuthorshipPlugin } from "@editora/authorship/editora";

const plugins = [BoldPlugin(), ItalicPlugin(), HistoryPlugin(), AuthorshipPlugin({ author: "Ana" })];

export function Essay() {
  return (
    <EditoraEditor
      plugins={plugins}
      toolbar={{ items: ["undo", "redo", "bold", "italic", "toggleAuthorship"] }}
    />
  );
}
```

### With the web component

```js
import { AuthorshipPlugin } from "@editora/authorship/editora";

editor.setConfig({
  plugins: ["bold", "italic", "history", AuthorshipPlugin({
    author: currentUser.name,
    state: savedRecord, // optional: continue an earlier record
    onReady: (authorship) => (window.authorship = authorship),
  })],
  toolbar: "undo redo | bold italic | toggleAuthorship",
});
```

### With any contenteditable editor

```js
import { attachAuthorship } from "@editora/authorship";

const authorship = attachAuthorship(document.querySelector("#editor"), { author: "Ana", autoStart: true });

// Save the record with the document
save({ html: editor.innerHTML, authorship: authorship.serialize() });

// Read a summary
const report = authorship.getReport();
report.byKind.pasted.share; // 0.21
report.activeMs;            // time spent writing
```

## Replay the writing

The replay shows the document as it was at every moment, coloured by origin, with play and pause, a timeline and speeds up to 50×. Pauses longer than 1.5 seconds are shortened, so hours of writing play in minutes. Only the text is replayed, not its formatting.

Open it from the panel, or from your own code with a saved record:

```js
import { openReplayView, createReplay } from "@editora/authorship";

const { log, origins } = authorship.serialize();
openReplayView(log, { origins });     // the replay dialog

createReplay(log).at(timestamp).text; // or the text at any moment, for your own view
```

By default typing is stored in short bursts. Pass `timing: "keystroke"` to keep every keystroke for a finer replay.

## What is recorded

| Origin | When |
| --- | --- |
| `existing` | Text that was there when recording started |
| `typed` | Typing, Enter, autocorrect, IME input |
| `pasted` | Paste or drop from outside, with the source: Word, Google Docs, Google Sheets, Excel, LibreOffice, Apple apps, VS Code, a web page or plain text |
| `ai` | Text inside an element with `data-provenance="ai"`, or announced as AI-written |
| `collaborator` | Edits from other people in a collaborative session |
| `tool` | Text the editor's own UI inserted (emoji picker, merge tags, slash menu) |
| `external` | Anything else |

Origins stay with the text when it moves: cut and paste, copy between editors, drag and drop, undo and redo. [`@editora/ai-review`](./ai-review) marks the AI suggestions people accept, so they are labelled as AI with no extra code.

## Save and continue

```js
const record = authorship.serialize(); // JSON: origins, text and the history log
authorship.start(record);              // after loading the same content again
```

If the content was edited somewhere that did not record authorship, the parts that differ are marked `external`.

## A record a server can verify

For cases where the record matters, a small **witness** server signs the history as people write, using its own clock. It only ever receives hashes, never the text. Later, `verifyWitnessed` checks that the history replays to the saved text, that nothing was changed after it was sealed, and when each part of the text existed. The package README has the [witness setup](https://github.com/ajaykr089/Editora/tree/main/packages/authorship#witness-server).

## What it does not do

It records where text came from. It does **not** detect cheating, and it does not guess whether text was written by AI. A record kept only in the browser can be faked by a determined user, and even a witnessed record proves when text existed, not who physically typed it. Use it to show people what is in a document and to label AI or pasted content honestly, not on its own as proof of misconduct.

## Privacy

Recording starts only when you start it (adding the Editora plugin is that choice). The toolbar button shows a red dot while it records: tell the people writing that it is on. The package sends nothing anywhere unless you set up a witness.

## More

- [Full API and options](https://github.com/ajaykr089/Editora/tree/main/packages/authorship#readme): AI disclosure export, labelling AI text, plugin options and the headless engine.
- [History plugin](../plugins/history): undo and redo while editing.
- [AI review](./ai-review): AI rewrites as suggestions to accept or reject.
