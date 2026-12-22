---
title: "Lexical vs Tiptap (2026): which editor framework"
sidebar_label: Lexical vs Tiptap
sidebar_position: 4
description: "Lexical vs Tiptap in December 2026: two MIT headless editor frameworks compared on document model, React and Vue support, extensions, collaboration, what is paid, setup code and stability."
keywords: [lexical vs tiptap, tiptap vs lexical, lexical or tiptap, prosemirror vs lexical, headless rich text editor, react rich text editor, tiptap alternative, lexical alternative]
---

# Lexical vs Tiptap

Lexical and Tiptap are the two most popular **headless** rich text editor frameworks for JavaScript. Both are MIT-licensed, both leave the UI to you, and both are good. They differ in their document model, framework reach, extension ecosystem and business model.

:::note Checked on 15 December 2026
Versions are from npm (Lexical 0.54.0, Tiptap 3.35.2). Tiptap prices are from tiptap.dev/pricing on that day. See [Sources](#sources).
:::

## The short answer

- **Pick Tiptap** if you want the largest set of ready extensions, Vue or Svelte support as well as React, a stable 3.x API, and the option to buy hosted collaboration, comments and AI later.
- **Pick Lexical** if you are React-first, care most about performance on long documents and a small core, and are happy that everything is open source with nothing to buy (and nothing to buy *from*).
- **If you don't want to build editor UI at all**, neither is a good fit. See [where Editora fits](#where-editora-fits).

## Side by side

| | Lexical | Tiptap |
| --- | --- | --- |
| Latest version (npm) | 0.54.0 (pre-1.0) | 3.35.2 |
| License | MIT | MIT (editor and open-source extensions) |
| Maintained by | Meta | Tiptap GmbH (company) |
| Built on | Its own engine | ProseMirror |
| Document model | Node tree with an immutable editor state, JSON | ProseMirror schema, JSON or HTML |
| Frameworks | React bindings; vanilla JS possible | React, Vue, Svelte and vanilla JS |
| Extensions | Official packages for lists, tables, code, links, markdown and more | Large official and community catalogue |
| Collaboration | `@lexical/yjs`, self-hosted | Open-source Yjs extension; hosted sync, comments, history on paid plans |
| Paid options | None from Meta | Start $49, Team $149, Business $999 a month (billed yearly) |
| npm downloads, week to 14 Dec 2026 | about 10.4 million (`lexical`) | about 43 million (`@tiptap/core`) |

## Setup code

**Lexical**:

```jsx
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { HistoryPlugin } from "@lexical/react/LexicalHistoryPlugin";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";

export function Editor() {
  return (
    <LexicalComposer initialConfig={{ namespace: "app", onError: (e) => { throw e; } }}>
      <RichTextPlugin contentEditable={<ContentEditable />} ErrorBoundary={LexicalErrorBoundary} />
      <HistoryPlugin />
    </LexicalComposer>
  );
}
```

**Tiptap**:

```jsx
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";

export function Editor() {
  const editor = useEditor({ extensions: [StarterKit] });
  return <EditorContent editor={editor} />;
}
```

Tiptap's `StarterKit` bundles headings, lists, quotes, code, history and more in one import, which is why Tiptap usually feels faster to start with. In both, the toolbar is yours to build.

## How they differ in daily work

- **Commands and state.** Tiptap uses chainable commands (`editor.chain().focus().toggleBold().run()`) over ProseMirror transactions. Lexical uses `editor.update(() => { ... })` with node APIs inside. Both work well. Tiptap's style is easier to pick up, and Lexical's fits React's mental model.
- **Custom nodes.** Tiptap extensions wrap ProseMirror node specs, and ProseMirror's long history means most problems have known answers. Lexical custom nodes are classes with `importJSON` and `exportJSON` and DOM methods.
- **Stability.** Tiptap is on a stable major version (3.x). Lexical is still 0.x and makes breaking changes in minor releases, so plan for upgrade work.
- **Business model.** Lexical has no paid tier. Tiptap's editor is free, and the company sells the cloud features around it. Some extensions people expect, such as comments, tracked changes and DOCX conversion, are on paid plans.

## Which one to pick

| Your situation | Better fit |
| --- | --- |
| Vue or Svelte app | Tiptap |
| Very long documents, performance is critical | Lexical |
| Want most features off the shelf | Tiptap |
| Must avoid any vendor relationship | Lexical |
| May want hosted collaboration and comments later | Tiptap |

## Where Editora fits

Both frameworks expect you to build the editor UI. [Editora](../intro.md) is the **finished-editor option with the same MIT license**: toolbar, dialogs, tables, media manager, [comments](../plugins/comments.md), track changes and [Yjs collaboration](../guide/features.md#collaboration-and-quality) are included and free, in React or any framework through a web component. You get less low-level control over the document model than with Lexical or Tiptap. That is the trade.

If you already have content in either, [@editora/rich-text-convert](../content-tools/rich-text-convert.md) converts Tiptap/ProseMirror and Lexical JSON (and Slate, Portable Text, Editor.js) to HTML or Markdown, with a report of anything it could not keep. Editora is far newer and smaller than both, so try it against your real documents first. If you want the move done for you, the maintainer takes it on as paid work, [quoted per job](../support.md#paid-help-for-your-team).

## Related comparisons

- [Tiptap alternatives](./tiptap-alternatives.md)
- [TinyMCE vs Tiptap](./tinymce-vs-tiptap.md)
- [TinyMCE vs Lexical](./tinymce-vs-lexical.md)
- [Editora vs TinyMCE, CKEditor, Tiptap, Quill and Lexical](../getting-started/alternatives.md)

## Sources

- Lexical: [lexical.dev](https://lexical.dev), [github.com/facebook/lexical](https://github.com/facebook/lexical)
- Tiptap pricing and license: [tiptap.dev/pricing](https://tiptap.dev/pricing)
- Versions and downloads: npm ([lexical](https://www.npmjs.com/package/lexical), [@tiptap/core](https://www.npmjs.com/package/@tiptap/core))

Something out of date? [Open an issue](https://github.com/ajaykr089/Editora/issues) and we will correct it.
