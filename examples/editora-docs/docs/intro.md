---
title: Editora Documentation
description: Official documentation for the Editora ecosystem covering editor runtime, React integration, plugins, themes, icons, and UI packages.
keywords: [editora, documentation, ecosystem, editor, react, plugins]
---

# Editora Documentation

Official documentation for the Editora ecosystem covering editor runtime, React integration, plugins, themes, icons, and UI packages.

:::tip New
In the editor: [find and replace](./plugins/find-replace.md) and [Markdown typing shortcuts](./plugins/markdown-shortcuts.md).

In the UI kit: 26 new components, 21 headless hooks, `asChild`, 13 copyable blocks, `editora diff`, Vue and Svelte typings and a theme builder. See [What's new](./whats-new.md), or start with a [tutorial](./tutorials/build-pages-from-blocks.md).
:::

## Coming from another editor?

Side-by-side comparisons with licences, prices and setup code, including when the other editor is the better choice: [TinyMCE vs Tiptap](./compare/tinymce-vs-tiptap.md), [TinyMCE vs CKEditor 5](./compare/tinymce-vs-ckeditor.md), [TinyMCE vs Lexical](./compare/tinymce-vs-lexical.md), [Lexical vs Tiptap](./compare/lexical-vs-tiptap.md) and [CKEditor vs Quill](./compare/ckeditor-vs-quill.md), or the alternatives to [TinyMCE](./compare/tinymce-alternatives.md), [Tiptap](./compare/tiptap-alternatives.md) and [CKEditor](./compare/ckeditor-alternatives.md).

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
