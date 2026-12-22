---
title: "A React editor with comments and track changes, free"
description: "Add threaded comments and track changes (suggested edits) to a React rich text editor with two free MIT plugins: signed-in authors, accept and reject, and saving the comments with the document."
sidebar_label: "Comments and track changes"
sidebar_position: 5
keywords: [react editor with comments, track changes react, suggested edits, collaborative editing, free tinymce comments alternative, editora]
---

# A React editor with comments and track changes

Comments and track changes are what turn a text box into a review tool. TinyMCE and CKEditor 5 sell them as paid features, and Tiptap sells comments as part of its paid plans. In Editora they're two free plugins under the MIT license. This guide adds both to a React editor, signs them with the current user and saves the comments with the document.

Tested on 16 December 2026 with React 19.3, `@editora/react` 1.2.1 and `@editora/plugins` 1.5.0.

## 1. Install

```bash
npm install @editora/react @editora/core @editora/plugins @editora/themes
```

## 2. The editor

```tsx title="src/ReviewEditor.tsx"
import { useMemo, useState } from "react";
import { EditoraEditor } from "@editora/react";
import { BoldPlugin, CommentsPlugin, HistoryPlugin, ItalicPlugin, TrackChangesPlugin } from "@editora/plugins";
import type { CommentThread } from "@editora/plugins";

import "@editora/themes/themes/default.css";
import "@editora/plugins/styles.css";

type Props = {
  user: { id: string; name: string };
  initialHtml: string;
  initialThreads: CommentThread[];
  onSave: (html: string, threads: CommentThread[]) => void;
};

export function ReviewEditor({ user, initialHtml, initialThreads, onSave }: Props) {
  const [html, setHtml] = useState(initialHtml);
  const [threads, setThreads] = useState(initialThreads);

  // Build the plugins once: a new list on every render would rebuild the editor.
  const plugins = useMemo(
    () => [
      BoldPlugin(),
      ItalicPlugin(),
      HistoryPlugin(),
      CommentsPlugin({ currentUser: user, initialThreads, onChange: (next) => setThreads(next) }),
      TrackChangesPlugin({ author: user.name, enabledByDefault: true, includeTimestamp: true }),
    ],
    [],
  );

  return (
    <>
      <EditoraEditor
        value={html}
        onChange={setHtml}
        plugins={plugins}
        toolbar={{ items: ["undo", "redo", "bold", "italic", "|", "addComment", "toggleComments", "|", "trackChanges"] }}
      />
      <button type="button" onClick={() => onSave(html, threads)}>
        Save
      </button>
    </>
  );
}
```

What the toolbar items do:

| Item | What it does |
| --- | --- |
| `addComment` | Opens a new comment in the side panel. With text selected, the comment quotes that text and stays anchored to it. |
| `toggleComments` | Shows or hides the comments panel: open, resolved and all threads, with replies. |
| `trackChanges` | One group with **Track Changes** (on or off), **Previous Change**, **Next Change**, **Accept All Changes** and **Reject All Changes**. |

## 3. How it behaves

- **Comments.** Select a few words, click **Add Comment**, type, and press Enter. The words get a highlight, and the thread shows in the panel with the author's name. Others can reply or resolve it.
- **Track changes.** With it on, what someone types is kept as a suggestion with their name and the time, instead of changing the text directly. **Accept All** makes the suggestions part of the text; **Reject All** removes them. See the [track changes plugin](../plugins/track-changes.md) for roles, keys and events.

A suggestion is stored in the HTML like this:

```html
<span class="rte-track-insert" data-track-change="insert" contenteditable="false"
      data-track-author="Priya Shah" data-track-time="2026-12-16T10:50:16.251Z"> Legal signed off.</span>
```

## 4. Save the comments with the document

A comment's highlight is part of the HTML, and the thread (author, text, replies) is data from `onChange`. **Save both, together**, and pass both back in when the document opens again:

```ts
await fetch(`/api/documents/${id}`, {
  method: "PUT",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ html, threads }),
});
```

To keep comments in the browser for a demo, without a backend, use `CommentsPlugin({ storageKey: "comments:doc-1" })` together with the editor's `autosave`. See the [comments plugin](../plugins/comments.md) for every option, including who may edit or delete a comment.

## 5. Who sees what

Comments and suggestions are signed with the user you pass in, so pass the signed-in user from your app. Your server decides who can open a document and who can save it.

These plugins don't send anything anywhere: Editora has no cloud service and no account. For several people editing at the same time, add the [collaboration plugin](../plugins/collaboration.md) and run [`@editora/collab-server`](https://github.com/ajaykr089/Editora/blob/main/packages/collab-server/README.md), which also checks on the server who may edit, suggest or only read.

## Next steps

- [Compare versions](../editor/plugins/index.md) with the version diff plugin, or add an approval workflow.
- Export the reviewed document [to Word](../content-tools/docx.md) or [to PDF](../content-tools/pdf.md), also free.
- [Next.js setup](./nextjs-rich-text-editor.md) if your app uses the App Router.
