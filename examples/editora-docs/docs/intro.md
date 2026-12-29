---
title: Editora Documentation
description: Docs for Editora, a free MIT rich text editor with comments, track changes, Word and PDF export built in, for React, Vue, Next.js and plain HTML, plus a UI kit.
keywords: [editora, documentation, ecosystem, editor, react, plugins]
---

# Editora Documentation

Editora is a free, MIT-licensed rich text editor with the features other editors charge for built in: [comments](./plugins/comments.md), [track changes](./plugins/track-changes.md), [Word import and export](./content-tools/docx.md), [PDF export](./content-tools/pdf.md) and [cleanup of pastes from Word](./content-tools/paste-cleaner.md). No license key, no editor-load limits. It works in React, Vue, Angular, Svelte and plain HTML, and comes with a UI kit built on the same design tokens.

**Set it up:** [Next.js](./tutorials/nextjs-rich-text-editor.md) · [React with comments and track changes](./tutorials/react-editor-comments-track-changes.md) · [Vue](./tutorials/vue-rich-text-editor.md) · [HTML forms (Laravel, Django, Rails)](./tutorials/html-rich-text-editor.md) · [Quick start](./getting-started/quick-start.md)

:::tip New
In the editor: [find and replace](./plugins/find-replace.md) and [Markdown typing shortcuts](./plugins/markdown-shortcuts.md).

In the UI kit: 26 new components, 21 headless hooks, `asChild`, 13 copyable blocks, `editora diff`, Vue and Svelte typings and a theme builder. See [What's new](./whats-new.md), or start with a [tutorial](./tutorials/build-pages-from-blocks.md).
:::

## Coming from another editor?

Side-by-side comparisons with licences, prices and setup code, including when the other editor is the better choice: [TinyMCE vs Tiptap](./compare/tinymce-vs-tiptap.md), [TinyMCE vs CKEditor 5](./compare/tinymce-vs-ckeditor.md), [TinyMCE vs Lexical](./compare/tinymce-vs-lexical.md), [Lexical vs Tiptap](./compare/lexical-vs-tiptap.md) and [CKEditor vs Quill](./compare/ckeditor-vs-quill.md), the [free alternatives to TinyMCE's premium plugins](./compare/tinymce-premium-plugins-free-alternatives.md), or the alternatives to [TinyMCE](./compare/tinymce-alternatives.md), [Tiptap](./compare/tiptap-alternatives.md) and [CKEditor](./compare/ckeditor-alternatives.md).

Looking for a React Native library, or a replacement for a package that is no longer maintained? See [the library comparisons](/docs/category/compare-libraries).

## Ecosystem packages

- `@editora/core`
- `@editora/react`
- `@editora/plugins`
- `@editora/themes`
- `@editora/icons`
- `@editora/react-icons`
- `@editora/ui-core`
- `@editora/ui-react`
- `@editora/light-code-editor`
- `@editora/markdown-editor`

### Content tools

Work with Editora or any other editor:

- `@editora/paste-cleaner`: clean pastes from Word, Google Docs, Sheets and the web
- `@editora/content-a11y`: accessibility checks and fixes for what authors write
- `@editora/ai-review`: AI rewrites as accept/reject suggestions
- `@editora/email-html`: editor HTML to email-safe HTML
- `@editora/rich-text-convert`: convert between Tiptap, Lexical, Slate, Portable Text, Editor.js, HTML and Markdown

See [Content tools](./content-tools/overview).

### React Native

For iOS and Android apps, with or without Expo:

- `@editora/react-native`: the editor, with a native toolbar
- `@editora/react-native-viewer`: shows saved rich text as native text
- `@editora/react-native-ai-review`: accept or reject AI changes on the phone
- `@editora/react-native-documents`: PDF, Word and Markdown files, made and opened on the phone
- `@editora/react-native-markdown`: Markdown and AI answers as native text, while they are written
- `@editora/react-native-composer`: the message box of a chat, with mentions, files and voice notes
- `@editora/react-native-drafts`: drafts and offline sending
- `@editora/react-native-ui`: 24 components with one theme
- `@editora/react-native-sortable`: drag-and-drop lists, grids, tags and boards
- `@editora/react-native-charts`: charts, gauges, heat maps and sparklines
- `@editora/react-native-data-grid`: tables with sort, filters, groups, editing, and CSV and Excel files
- `@editora/react-native-workflow`: workflows people build and follow on the phone
- `@editora/react-native-forms`: forms from JSON or SurveyJS, with conditions, photos, signatures, drafts, offline sending, answers as PDF and Excel files, and the same checks on the server
- `@editora/react-native-signature`: signature pad and drawing, with PNG and SVG export
- `@editora/react-native-icons`: 504 icons

See [React Native](./react-native/overview.md).

## Documentation principles

- Package-driven architecture
- Versioned content for releases
- API and implementation-first guidance
- Performance and accessibility as core constraints

## Next steps

1. Start with `Getting Started`.
2. Pick your package path (`Editor`, `UI`, `Icons`).
3. Follow a tutorial: [pages from blocks](./tutorials/build-pages-from-blocks.md), [headless hooks with Tailwind](./tutorials/headless-with-tailwind.md) or [theme your app](./tutorials/theme-your-app.md).
4. Use `Examples` for integration patterns and `Advanced/Live Playground` for interactive MDX demos.

## Quick links

- Short overview: [Every web developer should try Editora at least once](https://dev.to/ajaykr089/every-web-developer-should-try-editora-at-least-once-heres-why-2cag) on dev.to
- Source/code editor package: [`@editora/light-code-editor`](./packages/light-code-editor)
- Advanced example app: [`Hospital Management Showcase`](./examples/hospital-management-showcase)
