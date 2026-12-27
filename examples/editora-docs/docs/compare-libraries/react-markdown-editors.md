---
title: "TOAST UI Editor is archived: React Markdown editors (2026)"
sidebar_label: React Markdown editors
sidebar_position: 12
description: "TOAST UI Editor is deprecated and archived. Compare the maintained options: react-md-editor, MDXEditor, Milkdown, EasyMDE and Editora."
keywords: [react markdown editor, toast ui editor alternative, toast ui editor deprecated, easymde alternative, simplemde alternative, mdxeditor alternative, markdown editor with preview react, wysiwyg markdown editor react]
---

# TOAST UI Editor is archived: React Markdown editors compared

`@toast-ui/editor` still has 233,000 downloads a week, but npm now says "Package no longer supported" and the repository is archived. If you use it, or start fresh, here are the editors to look at.

:::note About this page
This page is on Editora's own docs, and one of the options is ours. We say where each library, ours included, is the better or worse choice. Versions, dates and weekly downloads are from npm on **27 December 2026**; features are from each project's own README and docs. See [Sources](#sources).
:::

## First: which kind?

- **Source with preview.** People type Markdown and see the result next to it. The text stays exactly as written. For developers, docs and README files.
- **WYSIWYG.** People see formatted text and Markdown is only the storage format. For everyone else. The editor writes the Markdown, so spacing and unusual syntax may change when a file is opened and saved.

TOAST UI Editor had both, which few others do.

## At a glance

| | Editora | @uiw/react-md-editor | MDXEditor | Milkdown (Crepe) | EasyMDE | TOAST UI Editor |
| --- | --- | --- | --- | --- | --- | --- |
| Package | `@editora/markdown-editor` | `@uiw/react-md-editor` | `@mdxeditor/editor` | `@milkdown/crepe` | `easymde` | `@toast-ui/editor` |
| Version | 0.3.1 | 4.2.8 | 5.0.4 | 7.27.0 | 2.21.0 | 3.2.3 |
| Released | December 2026 | December 2026 | December 2026 | December 2026 | May 2026 | November 2026, archived |
| Downloads a week | 462 | 983,000 | 1.5 million | 718,000 | 283,000 | 233,000 |
| Kind | Source and preview; rich text too | Source and preview | WYSIWYG, with a source view | WYSIWYG | Styled source | Both |
| Frameworks | React | React | React | Any | Any | Any |
| Toolbar | Yes | Yes | Yes, you choose its parts | Yes | Yes | Yes |
| Tables | Yes | Yes | Yes, edited in place | Yes, edited in place | Yes, as source | Yes |
| MDX and JSX components | No | No | Yes | No | No | No |
| Scroll sync with the preview | By block | Yes | Not needed | Not needed | Yes | Yes |

All are MIT.

## Editora Markdown editor

[`@editora/markdown-editor`](../packages/markdown-editor.md) is a code editor with a toolbar next to a live preview. You can [try it in the browser](https://editorakit.dev/markdown/) without an account.

```tsx
import { useState } from 'react';
import { MarkdownEditor } from '@editora/markdown-editor';

export function Notes() {
  const [markdown, setMarkdown] = useState('# Hello');
  return <MarkdownEditor value={markdown} onChange={setMarkdown} />;
}
```

**Better at**: long files. Line numbers, find and replace, and a preview that scrolls with the block you edit, not by percentage. The preview is sanitized and has footnotes, task lists, front matter and optional math. People who don't know Markdown can switch to a rich text view, which makes it the closest match to TOAST UI Editor here.

**Worse at**: size and simplicity. It brings the Editora editor with it and needs style sheets to be loaded, so for one small comment field `@uiw/react-md-editor` is lighter. It is new and has few users.

## @uiw/react-md-editor

[@uiw/react-md-editor](https://github.com/uiwjs/react-md-editor) is a `textarea` with a toolbar and a preview. It is simple, popular and quick to add. The README tells you to sanitize the preview yourself if other people write the text, so do.

## MDXEditor

[MDXEditor](https://github.com/mdx-editor/editor) feels like a document editor and stores Markdown. It is built on Lexical and can edit JSX components inside the text, which makes it the choice for MDX documentation. You put the plugins and the toolbar together yourself.

## Milkdown

[Milkdown](https://github.com/Milkdown/milkdown) is a WYSIWYG framework on ProseMirror and remark. Its ready-made editor, Crepe, looks good at once and works outside React. Below it there is a plugin system for almost everything.

## EasyMDE

[EasyMDE](https://github.com/Ionaru/easy-markdown-editor) continues SimpleMDE: one text field that styles Markdown while you type, with autosave and spell checking. No framework needed.

## Moving from TOAST UI Editor

1. Your content is Markdown already, so nothing has to be converted. Call `getMarkdown()` and give it to the new editor.
2. List the plugins you use (charts, merged table cells, UML, color). They write syntax that no other editor here reads.
3. Did your users work in the WYSIWYG tab? Then look at Editora's rich text view, MDXEditor or Milkdown first.

## Related

- [Tiptap alternatives](../compare/tiptap-alternatives.md) and [Lexical vs Tiptap](../compare/lexical-vs-tiptap.md), if you store HTML or JSON instead
- [React Native Markdown libraries compared](./react-native-markdown-libraries.md)

## Sources

- Deprecation: [@toast-ui/editor on npm](https://www.npmjs.com/package/@toast-ui/editor), [nhn/tui.editor](https://github.com/nhn/tui.editor) (archived)
- npm: [@uiw/react-md-editor](https://www.npmjs.com/package/@uiw/react-md-editor), [@mdxeditor/editor](https://www.npmjs.com/package/@mdxeditor/editor), [@milkdown/crepe](https://www.npmjs.com/package/@milkdown/crepe), [easymde](https://www.npmjs.com/package/easymde), [@editora/markdown-editor](https://www.npmjs.com/package/@editora/markdown-editor)

Something out of date? [Open an issue](https://github.com/ajaykr089/Editora/issues) and we will correct it.
