---
title: "Add a rich text editor to Next.js (App Router)"
description: "A free, MIT rich text editor in a Next.js App Router app: a client component for the editor, server rendering that works, and a server action to save the HTML. Tested with Next.js 16."
sidebar_label: "Next.js"
sidebar_position: 4
keywords: [next.js rich text editor, nextjs wysiwyg editor, react rich text editor, app router, server actions, editora]
---

# Add a rich text editor to Next.js

This guide adds the Editora editor to a Next.js App Router app. It covers a client component for the editor, saving the HTML with a server action, and loading saved content. Editora is MIT licensed, needs no API key and has no editor-load limits.

Tested on 16 December 2026 with Next.js 16.5, React 19.3, `@editora/react` 1.2.1 and `@editora/plugins` 1.5.0.

## 1. Install

In your Next.js app:

```bash
npm install @editora/react @editora/core @editora/plugins @editora/themes
```

## 2. Load the styles once

Import the editor's two stylesheets in your root layout, so every page that shows an editor has them:

```tsx title="app/layout.tsx"
import "@editora/themes/themes/default.css";
import "@editora/plugins/styles.css";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
```

## 3. Make the editor a client component

The editor runs in the browser, so put it in a file that starts with `"use client"`. Next.js still renders it on the server first: Editora's packages are safe to import there, and the editor starts working when the page loads in the browser.

```tsx title="app/components/PostEditor.tsx"
"use client";

import { useState, useTransition } from "react";
import { EditoraEditor } from "@editora/react";
import {
  BoldPlugin,
  HeadingPlugin,
  HistoryPlugin,
  ItalicPlugin,
  LinkPlugin,
  ListPlugin,
} from "@editora/plugins/lite";
import { savePost } from "../actions";

// Create the plugins once, outside the component, so the editor is not rebuilt on every render.
const plugins = [HeadingPlugin(), BoldPlugin(), ItalicPlugin(), ListPlugin(), LinkPlugin(), HistoryPlugin()];
const toolbar = { items: ["undo", "redo", "heading", "bold", "italic", "link", "bullist", "numlist"] };

export function PostEditor({ initialHtml }: { initialHtml: string }) {
  const [html, setHtml] = useState(initialHtml);
  const [saving, startSaving] = useTransition();
  const [status, setStatus] = useState("");

  function save() {
    startSaving(async () => {
      await savePost(html);
      setStatus("Saved");
    });
  }

  return (
    <>
      <EditoraEditor value={html} onChange={setHtml} plugins={plugins} toolbar={toolbar} placeholder="Write your post…" />
      <button type="button" onClick={save} disabled={saving}>
        {saving ? "Saving…" : "Save"}
      </button>
      <span role="status">{status}</span>
    </>
  );
}
```

`@editora/plugins/lite` holds the common plugins and keeps your bundle small. Import from `@editora/plugins` for the rest, such as tables, media, comments and track changes.

## 4. Save with a server action

```ts title="app/actions.ts"
"use server";

import { db } from "@/lib/db"; // your database client (Prisma in this example)

export async function savePost(html: string) {
  // Sanitize on the server before you store or show the HTML, then save it to your database.
  await db.post.update({ where: { id: 1 }, data: { body: html } });
}
```

Never trust HTML that comes from a browser: clean it on the server with a sanitizer such as DOMPurify or sanitize-html before you store it or show it to other people. See [Security and autosave](../guide/security-autosave.md).

## 5. Load saved content on the page

The page is a server component: load the post there and pass its HTML to the editor.

```tsx title="app/posts/[id]/edit/page.tsx"
import { PostEditor } from "../../../components/PostEditor";
import { db } from "@/lib/db";

export default async function EditPost({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const post = await db.post.findUnique({ where: { id: Number(id) } });

  return (
    <main>
      <h1>Edit post</h1>
      <PostEditor initialHtml={post?.body ?? ""} />
    </main>
  );
}
```

:::caution Inside a `<form>`
In `@editora/react` 1.2.1 and earlier, the toolbar buttons have no `type`, so inside a `<form>` a click on Bold also submits the form. Save with a button and a server action, as above, or keep the editor outside the `<form>` until a release fixes this.
:::

## Show the saved HTML

To show a post to readers, render the stored (sanitized) HTML in a server component. Readers don't need the editor's JavaScript:

```tsx
<article dangerouslySetInnerHTML={{ __html: post.body }} />
```

## Next steps

- Add more tools: [the plugin list](../editor/plugins/index.md), or [comments and track changes](./react-editor-comments-track-changes.md).
- Change the look: [themes](../editor/themes/index.md), including dark mode.
- All props: [`@editora/react`](../editor/react/index.md).
- Starting from nothing? `npm create editora@latest` sets up a React app with the editor already in it.
