---
title: "TinyMCE vs Lexical (2026): which editor to use"
sidebar_label: TinyMCE vs Lexical
sidebar_position: 3
description: "TinyMCE vs Lexical in December 2026: a finished GPL editor with a toolbar vs Meta's MIT editor framework you build on. License, cost, what you have to build yourself, React setup code and how to choose."
keywords: [tinymce vs lexical, lexical vs tinymce, lexical editor, tinymce alternative, lexical alternative, meta lexical, react rich text editor]
---

# TinyMCE vs Lexical

This comparison looks like "editor vs editor", but it is really **product vs framework**. TinyMCE is a complete WYSIWYG editor: install it and your users have a toolbar, menus and dialogs. Lexical, from Meta, is an **editor framework**: a fast, reliable editing core with React bindings, and every piece of UI is yours to build.

:::note Checked on 15 December 2026
Versions are from npm (TinyMCE 8.11.1, Lexical 0.54.0). TinyMCE prices are from tiny.cloud/pricing on that day. See [Sources](#sources).
:::

## The short answer

- **Pick TinyMCE** if you need a full-featured editor this week, and the GPL or TinyMCE's per-load pricing works for you.
- **Pick Lexical** if you are building an editor into a React product, want an MIT license and full control, and have engineers to build the toolbar, link dialog, tables UI and so on.
- **If you want a finished editor with an MIT license**, see [where Editora fits](#where-editora-fits).

## Side by side

| | TinyMCE | Lexical |
| --- | --- | --- |
| What it is | Finished WYSIWYG editor | Editor framework (headless) |
| Latest version (npm) | 8.11.1 | 0.54.0 (pre-1.0, so APIs still change between releases) |
| License | GPL-2.0-or-later, or commercial | MIT |
| License key | Required (`'gpl'` or commercial); TinyMCE 8 is disabled without one | None |
| Cost | Free under GPL; Cloud plans from $79 a month (5,000 editor loads) | Free |
| UI included | Toolbar, menus, dialogs, skins | Only a plain editable area; the playground app shows examples to copy |
| Content format | HTML | Lexical JSON state; HTML through `@lexical/html` |
| React | `@tinymce/tinymce-react` wrapper | First-class (`@lexical/react`) |
| Collaboration | Comments and revision history on paid plans | Yjs binding (`@lexical/yjs`), you run the server |
| Backed by | Tiny Technologies | Meta |
| npm downloads, week to 14 Dec 2026 | about 1.6 million | about 10.4 million |

## What "you build the UI" means with Lexical

A minimal Lexical editor in React:

```jsx
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { HistoryPlugin } from "@lexical/react/LexicalHistoryPlugin";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";

const config = { namespace: "PostEditor", onError: (error) => { throw error; } };

export function PostEditor() {
  return (
    <LexicalComposer initialConfig={config}>
      <RichTextPlugin contentEditable={<ContentEditable />} ErrorBoundary={LexicalErrorBoundary} />
      <HistoryPlugin />
    </LexicalComposer>
  );
}
```

That gives you an editable area with undo. Bold works with the keyboard shortcut, but there is no toolbar. Lists, links, tables, images and code blocks each need their node package, their plugin and **your** toolbar buttons, dialogs and styles. Teams commonly start from Lexical's playground source.

The same editor in TinyMCE:

```jsx
import { Editor } from "@tinymce/tinymce-react";

export function PostEditor() {
  return (
    <Editor
      tinymceScriptSrc="/tinymce/tinymce.min.js"
      init={{ license_key: "gpl", plugins: "lists link table image code", toolbar: "bold italic | bullist numlist | link image table | code" }}
    />
  );
}
```

## Strengths and costs

**Lexical's strengths**: speed on large documents, a small core, a clean update model that is easy to reason about in React, JSON state that is easy to store and validate, and Meta using it in production. **Its costs**: weeks of UI work, a 0.x API that still has breaking changes, and features such as comments or track changes that you build yourself.

**TinyMCE's strengths**: one of the most complete feature sets of any editor, mature paste handling, accessibility work done for you, and many years of production use. **Its costs**: the GPL or a subscription, per-load pricing that grows with traffic, and less control over the document model.

## Which one to pick

| Your situation | Better fit |
| --- | --- |
| CMS, admin panel or internal tool that needs a standard editor quickly | TinyMCE |
| The editor is the product (notes, docs, chat composer) | Lexical |
| Closed-source product, no budget for a license | Lexical |
| No front-end time to build editor UI | TinyMCE |
| Need custom node types with strict structure | Lexical |

## Where Editora fits

[Editora](../intro.md) gives you TinyMCE's side of the table, a **finished editor with toolbar, tables, media manager, find and replace and comments**, under Lexical's side of the license: **MIT, no key, no usage pricing**. It works in React and, as a web component, anywhere else.

```tsx
import { EditoraEditor } from "@editora/react";
import { BoldPlugin, ItalicPlugin, ListPlugin, LinkPlugin, TablePlugin } from "@editora/plugins";
import "@editora/plugins/styles.css";
import "@editora/themes/themes/default.css";

export const PostEditor = () => (
  <EditoraEditor plugins={[BoldPlugin(), ItalicPlugin(), ListPlugin(), LinkPlugin(), TablePlugin()]} />
);
```

Already on Lexical and thinking of moving? [@editora/rich-text-convert](../content-tools/rich-text-convert.md) turns Lexical JSON into HTML and lists anything it could not carry over. The honest caveat: Editora is young, with a small community and paid help from one maintainer ([quoted per job](../support.md#paid-help-for-your-team)) rather than a support team, while both TinyMCE and Lexical are widely used. Prototype with your own content before you switch.

## Related comparisons

- [Lexical vs Tiptap](./lexical-vs-tiptap.md)
- [TinyMCE vs Tiptap](./tinymce-vs-tiptap.md)
- [TinyMCE vs CKEditor 5](./tinymce-vs-ckeditor.md)
- [TinyMCE alternatives](./tinymce-alternatives.md)

## Sources

- TinyMCE license key: [tiny.cloud/docs/tinymce/latest/license-key](https://www.tiny.cloud/docs/tinymce/latest/license-key/)
- TinyMCE pricing: [tiny.cloud/pricing](https://www.tiny.cloud/pricing/)
- Lexical: [lexical.dev](https://lexical.dev) and [github.com/facebook/lexical](https://github.com/facebook/lexical)
- Versions and downloads: npm ([tinymce](https://www.npmjs.com/package/tinymce), [lexical](https://www.npmjs.com/package/lexical))

Something out of date? [Open an issue](https://github.com/ajaykr089/Editora/issues) and we will correct it.
