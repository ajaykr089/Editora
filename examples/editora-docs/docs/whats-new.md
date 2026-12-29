---
title: "What's new"
description: "What's new in Editora: the latest releases of the rich text editor, its plugins, the UI components, the React Native packages and the CLI."
sidebar_label: "What's new"
keywords: [release notes, workflow builder, new components, headless, blocks, shadcn, radix, changelog]
---

# What's new

## React Native

Editora is now in React Native and Expo, with sixteen packages: an [editor](./react-native/editor.md), a
[viewer](./react-native/viewer.md) that needs no WebView, [AI review](./react-native/ai-review.md),
[PDF, Word and Markdown files](./react-native/documents.md), a [UI kit](./react-native/ui.md) and
[504 icons](./react-native/icons.md). Start with the [overview](./react-native/overview.md), or
[build a notes app](./react-native/build-a-notes-app.md).

Ten of them are new. Three are made for chats and for phones that lose their connection:

- [`@editora/react-native-markdown`](./react-native/markdown.md) shows an AI answer as native text while it is being written.
- [`@editora/react-native-composer`](./react-native/composer.md) is the message box: mentions, commands, files, voice notes
  and a stop button.
- [`@editora/react-native-drafts`](./react-native/drafts.md) keeps drafts, and sends messages and uploads when it can.

The other seven are for the rest of the app:

- [`@editora/react-native-sortable`](./react-native/sortable.md) has lists, grids, tags and boards that people put in order by
  hand, also with a screen reader.
- [`@editora/react-native-charts`](./react-native/charts.md) draws lines, bars, candlesticks, donuts, gauges, heat maps and
  sparklines from the same data as the charts for the web.
- [`@editora/react-native-document-preview`](./react-native/document-preview.md) shows PDF, Word, Markdown, CSV, code and
  pictures inside the app, with search and zoom.
- [`@editora/react-native-data-grid`](./react-native/data-grid.md) shows thousands of rows with pinned columns, filters, groups
  and totals. People edit cells like in a spreadsheet, and share the table as CSV or Excel.
- [`@editora/react-native-workflow`](./react-native/workflow.md) is the workflow builder for a finger, for the same workflows as
  on the web, and shows how each run went.
- [`@editora/react-native-forms`](./react-native/forms.md) shows forms that your server describes in JSON, with conditions,
  repeated parts, photos, signatures and bar codes. It also reads forms made with SurveyJS. A form waits on the phone until there is
  a connection, and your server can check the answers again. Answers can be shared as a PDF, a CSV or an Excel file.
- [`@editora/react-native-signature`](./react-native/signature.md) lets people sign and draw, and makes PNG and SVG files of it.

In `@editora/react-native` **0.2**, tables can be resized by hand and have a toolbar of their own.

## Form fields

Every field of `@editora/ui-core` **0.15**, `@editora/ui-react` **0.14** and `@editora/react-native-ui` **0.2** takes the same
[looks](./ui-react/field-looks.mdx): `outlined`, `filled`, `underlined`, `soft` and a `pill` shape. `floatingLabel` puts the label
into the border or to the top of the field, as in Material.

## PDF and Word files

`@editora/pdf` **0.6** makes [PDF files](./content-tools/pdf.md) with everything a report needs, in the browser and in Node:

![Two pages of a PDF: a report with contents, a formula, tables, footnotes and a chart](/img/pdf/report.webp)

- [Formulas](./content-tools/pdf.md#formulas-footnotes-and-contents) are typeset, footnotes stand at the bottom of their page,
  and the table of contents has page numbers.
- [SVG images](./content-tools/pdf.md#images) stay vectors, with shadows, masks, every filter and HTML labels, and their words
  can be searched.
- WebP, GIF, BMP and AVIF pictures go in without a browser, also with wide colours and HDR.
- `compress: 'stable'` gives [the same file everywhere](./content-tools/pdf.md#the-same-file-everywhere), byte for byte, in
  every browser and in Node.
- `pdfa: true` writes [PDF/A-2a](./content-tools/pdf.md#archive-files-pdfa) for archives, `hyphenation` breaks long words, and
  WOFF and WOFF2 fonts can be embedded.
- [Arabic, Hebrew, Hindi, Thai and other scripts](./content-tools/pdf.md#arabic-hindi-thai-add-harfbuzz) are written as they
  should be read.

`@editora/docx` **0.5** turns formulas into [Word equations](./content-tools/docx.md) that can be edited there, and reads the
equations of Word files as formulas.

```bash
npm install @editora/pdf@^0.6.0 @editora/docx@^0.5.0 @editora/rich-text-convert@^0.4.0
```

## In the editor

`@editora/plugins` **1.11**, with `@editora/core` **1.9** and `@editora/react` **1.5.1**, adds two plugins and fixes typing
on phones and with input methods:

- A [table of contents](./plugins/table-of-contents.md) that follows the headings.
- A [link checker](./plugins/link-checker.md) that lists the links that do not work and helps you fix them.
- Comments stay on the text they were put on, also across paragraphs, list items and table cells.
- Text composed with an input method, such as Japanese, is undone in one step, and is no longer doubled in the React
  editor.
- Checklists, headings and lists started on an empty line, and content pasted before a heading, stay where they belong.


`@editora/markdown-editor` **0.3** keeps footnotes and math in its rich-text view, and types faster in long documents.

```bash
npm install @editora/core@^1.9.0 @editora/plugins@^1.11.0 @editora/react@^1.5.1
```

### Before that

`@editora/plugins` **1.10**, with `@editora/core` **1.8**, `@editora/react` **1.5** and `@editora/themes` **1.2**, follows
a test of every package in Chromium, Firefox and WebKit:

- The toolbar is flat: no box around each button, thin lines between the groups, and the button that is on takes your
  theme's main colour.
- The text colour and highlight pickers have 32 named colours in four tones, the colours used last, and a field for any
  hex colour. "Automatic" and "No highlight" take a colour off again.
- A toolbar button works before anyone has clicked into the text, and the status bar counts words and lines correctly.
- TypeScript projects compile with `skipLibCheck` off.

`@editora/ui-core` **0.14** and `@editora/ui-react` **0.13** give focus back to the button that opened a dialog, menu or
popover, show tables of tens of thousands of rows with only the visible ones in the page, and have flat badges whose
text reads at 4.5:1 in every theme.

`@editora/pdf` **0.3** asks for a font only when a document needs it. Its page now says
[which font to supply for each language](./content-tools/pdf.md#languages-which-fonts-to-supply), and how to make a PDF of
Hindi, Arabic, Hebrew or Thai text, which a font alone does not solve.

```bash
npm install @editora/core@^1.8.0 @editora/plugins@^1.10.0 @editora/react@^1.5.0 @editora/themes@^1.2.0
```

`@editora/ui-vue`, `@editora/ui-angular` and `@editora/ui-svelte` are no longer developed. Use `@editora/ui-core` in Vue,
Angular and Svelte: the elements work there directly.

`@editora/plugins` **1.9**, with `@editora/core` **1.7** and `@editora/react` **1.4**, is a large pass over the plugins
for review, checks and files:

- The [accessibility checker](./plugins/a11y-checker.md) has 28 rules, contrast among them, and fixes you can undo.
- [Version diff](./plugins/version-diff.md) shows changed formatting, links, headings, tables and pictures, not only text.
- The [approval workflow](./plugins/approval-workflow.md) needs a name, asks for as many approvers as you set, and ties
  each sign-off to the exact text. Your server still has to check it.
- [Spell check](./plugins/spell-check.md) has a full English dictionary, so ordinary words are no longer flagged.
- [Word and PDF](./plugins/document-manager.md) export from the toolbar writes real text, links and tables.
- [Templates](./plugins/template.md) keep their formatting and cannot run scripts.
- Plugin panels and dialogs share one design. On an editor of 720 px or wider, panels sit
  beside the text instead of covering it; a narrower one gets a full-size sheet.

```bash
npm install @editora/core@^1.7.0 @editora/plugins@^1.9.0 @editora/react@^1.4.0
```

What every plugin does, and where it stops, is in the [plugin directory](./plugins/plugin-directory.md).

`@editora/core` **1.5** makes [`<editora-editor>` a form field](./editor/web-component/index.md#in-a-form): give it a
`name` and its HTML is sent with the form, like a textarea. `required`, form reset, a disabled fieldset, `value`,
`checkValidity()` and `reportValidity()` work as on a native field, and `aria-describedby` and `aria-invalid` reach the
editable area so a screen reader reads your error message.

On a dark Editora UI page (`<html data-theme="dark">`), a dark editor now takes the page's colours for its toolbar,
menus and writing area, and with `@editora/plugins` 1.4.2 so do the plugin dialogs (link, table, emoji, comments and
the rest). Toolbar menus open in the top layer, so the editor's edges no longer hide them.

```bash
npm install @editora/core@^1.5.0 @editora/plugins@^1.4.2
```

`@editora/core` **1.5.1** takes the editor's name from `aria-labelledby`, so it can point at your form's visible label.
`@editora/react` **1.2** adds the matching props, `ariaDescribedBy` and `ariaInvalid`, and lists `ariaLabel` and
`ariaLabelledBy` in its typings:

```tsx
<span id="post-label">Post</span>
<EditoraEditor ariaLabelledBy="post-label" ariaDescribedBy={error ? "post-error" : undefined} ariaInvalid={!!error} />
{error ? <p id="post-error">{error}</p> : null}
```

`@editora/ui-core` **0.11** makes its form fields behave like native ones in the places a real form needs:
`checkValidity()`, `reportValidity()` and `validity` on every field, and `focus()` that reaches the control, so you can
move focus to the first field with an error. A focused field keeps focus when its error appears, a `ui-select` keeps a
value set before its options arrive (as with Angular's `@for`), and `ui-item` with an `href` goes through your router.

```bash
npm install @editora/core@^1.5.1 @editora/react@^1.2.0 @editora/ui-core@^0.11.0 @editora/ui-react@^0.10.1
```

`@editora/ui-core` **0.12.1** keeps focus where it is when a component updates while you use it. Changing a label, an
error or button text on a focused combobox, dialog, pager or other component used to rebuild it and drop focus to the
page; now focus stays on the same control, with the caret where it was. A component also waits for an IME
(Japanese, Chinese, Korean input, dictation) to finish composing before it updates, so the composition is not cut off.

```bash
npm install @editora/ui-core@^0.12.1
```

New [app starters](https://github.com/ajaykr089/Editora/tree/main/examples) for React, Vue and Angular show all of this
in a full app: sign-in, a dashboard, orders, and a blog written with the editor.

`@editora/ui-core` **0.10.2**: fields set from script send their new value at once, and `ui-card` no longer clips a
select menu that opens past its edge.


`@editora/plugins` 1.3 adds two plugins that every modern editor has:

- [Find and replace](./plugins/find-replace.md): Cmd/Ctrl+F opens a panel that highlights every match, with match case, whole words and regular expressions. Replace one match or all of them, each as one undo step. Also as `@editora/find-replace`.
- [Markdown shortcuts](./plugins/markdown-shortcuts.md): type `## ` for a heading, `- ` for a list, `**bold**` for bold, and the editor formats it as you go. Undo, or Backspace straight after, leaves what you typed. Also as `@editora/markdown-shortcuts`.
- [Pasting Markdown](./plugins/markdown-shortcuts.md#pasting-markdown) (plugins 1.4): with the same plugin, Markdown pasted as plain text, such as a chat assistant's answer or a README, comes in formatted. Undo gives back the text.

```bash
npm install @editora/plugins@^1.3.0 @editora/react@^1.1.4
```

With `<editora-editor>`, add `findReplace` to `toolbar-items` and `markdownShortcuts` to `plugins` (`@editora/core` 1.3).

## Content tools

[`@editora/pdf`](./content-tools/pdf.md) 0.1 exports what people write as a PDF with **real text**: selectable and
searchable, with working links, bookmarks from the headings, tables, images, headers, footers and page numbers. The
file is tagged for screen readers, and with your own font embedded it passes PDF/UA-1. It has no dependencies, runs
in the browser and in Node, and works from any format [`@editora/rich-text-convert`](./content-tools/rich-text-convert.md)
reads (Tiptap, Lexical, Slate, HTML, Markdown...). `@editora/pdf/ui` adds `downloadPdf` and `openPdf`, and
`npx @editora/pdf notes.md -o notes.pdf` converts files. [Try it live](./content-tools/pdf.md#try-it).

`@editora/rich-text-convert` 0.2 and [`@editora/docx`](./content-tools/docx.md) 0.2 (Word import and export) carry **page breaks**: from Editora's page-break plugin,
Word, Google Docs and print stylesheets into Markdown, HTML, Word and PDF.

```bash
npm install @editora/pdf @editora/rich-text-convert
```

## Workflow builder

[`@editora/workflow`](./workflow/index.md) is a workflow builder for any framework: a step palette, a canvas that
routes branches and loops, a settings panel for each step, checks as you edit, and a run view. It has no dependencies.

**0.2** is built for everyday use on large workflows (see [Editing](./workflow/editing.md)):

- Select several steps with Shift-click or a Shift-drag box. Move, duplicate, delete, copy or cut them together, or use
  the right-click menu. Copy and paste go through the system clipboard, so steps move between tabs and builders.
- Turn a step off: it stays in the workflow and runs pass over it.
- With `errorHandling`, each step sets retries, then stops, carries on, or follows a red **On error** line.
- With `expressions`, typing `{{` in a text field lists the values earlier steps make. A name no step makes is flagged,
  and `values` adds the names your runner provides.
- `?` shows every keyboard shortcut. With 500 steps, typing, moving, adding and undoing each take a few dozen
  milliseconds or less.

**0.2.1**: error lines leave from their red port and run beside the cards. `<editora-workflow>` takes `values`,
`errorHandling` and `expressions` as properties. A redraw, such as a new button label while someone types, keeps
focus and the caret in the field.

**0.3** runs the workflows it builds. [`@editora/workflow/runner`](./workflow/runner.md) takes one handler per step
type and follows the lines from the trigger, with `{{ values }}` filled in, retries, error lines, turned-off steps and
loops. A step can wait for an approval and resume later from saved state. The run it returns goes straight into the
run view. No DOM, no dependencies, 5 KB gzipped.

```bash
npm install @editora/workflow@^0.3.0
```

## In the UI kit

The UI kit grew a lot from **0.6 to 0.9** (`@editora/ui-core`, `@editora/ui-react`) and **1.1 to 1.4** (`@editora/cli`). The aim was to cover everything you would reach for in shadcn/ui or Radix, and to be ready for production use. This page lists the new pieces and links to their docs. Every change, with details, is in the [changelogs on GitHub](https://github.com/ajaykr089/Editora/releases).

```bash
npm install @editora/ui-react@^0.9.0     # React
npm install @editora/ui-core@^0.9.0      # any framework, or none
```

### New components

26 new custom elements in `@editora/ui-core`, with React wrappers in `@editora/ui-react`:

| Area | Components |
| --- | --- |
| Text and typography | [Heading, Text, Prose](./ui-react/interactive/typography.md), [Kbd](./ui-react/interactive/kbd.md), [Code block](./ui-react/interactive/code-block.md) |
| Feedback | [Spinner](./ui-react/interactive/spinner.md), [Announcer and `announce()`](./ui-react/interactive/announcer.md) for screen reader messages, [Accessible icon](./ui-react/interactive/accessible-icon.md) |
| Forms | [Input group](./ui-react/form-inputs/input-group.md) (addons, buttons and icons inside a field), [Native select](./ui-react/form-inputs/native-select.md), [Button group](./ui-react/interactive/button-group.md) |
| Lists and data | [Item and item group](./ui-react/interactive/item.md), [Data list](./ui-react/interactive/data-list.md) (label and value pairs), [Carousel](./ui-react/interactive/carousel.md) |
| Chat and AI | [Message, bubble, marker, message scroller, attachments and trace](./ui-react/interactive/chat.md) (a chat transcript that follows streamed answers), [Question and questionnaire](./ui-react/interactive/questionnaire.md) |
| Charts | [Chart](./ui-react/interactive/chart.md) now has **pie** and **radar** types and a six-colour palette (`--ui-chart-1` … `--ui-chart-6`) |

`Button` also gained the `outline`, `soft`, `surface` and `link` looks.

### Headless hooks

21 `useHeadless*` hooks (and matching `create*` controllers in `@editora/ui-core/headless` for code without React) give you the behaviour of a component on **your own markup and styles**. That covers WAI-ARIA roles, keyboard, focus, dismissal, positioning and form values. They are built for Tailwind or any CSS of your own:

Dialog, popover, menu, context menu, tabs, listbox, select, combobox, accordion, collapsible, tooltip, hover card, toggle group, toolbar, checkbox, switch, radio group, slider, navigation menu, scroll area, toaster.

They work by keyboard, mouse and touch, and are tested in Chromium, Firefox and WebKit. Read the [headless hooks guide](./ui-react/headless.md), or follow the [tutorial](./tutorials/headless-with-tailwind.md).

### `asChild`

`Popover.Trigger`, `HoverCard.Trigger`, `Dropdown.Trigger`, `Menu.Trigger`, `Accordion.Trigger`, `NavigationMenu.Trigger` and `NavigationMenu.Link` take `asChild`: they render your element (a router `<Link>`, your own button) with their behaviour merged in.

```tsx
<NavigationMenu.Link asChild>
  <Link href="/blog">Blog</Link>
</NavigationMenu.Link>
```

### Blocks

13 page sections to copy into your app and edit: sign in, sign up, settings profile, dashboard, app shell, chat, pricing, orders table, checkout, team members, FAQ, empty state and 404. All of them work in light and dark themes and pass an axe check.

```bash
npx @editora/cli add block-pricing
```

See [Blocks](./ui-react/blocks.md) and the [blocks tutorial](./tutorials/build-pages-from-blocks.md).

### Copy the source, the shadcn way

`@editora/cli` copies a component's source into your project, so you own it:

- `editora add <name> --copy` copies a component and exactly the files it imports. Each file is checked against its hash, and the element names are renamed to your prefix (`app-button`). `--js` writes JavaScript instead of TypeScript.
- **New in 1.4:** `editora diff` shows what changed in your copies, from you and from upstream. A unified diff shows each change, and `--check` fails a CI job when something differs.
- **New in 1.4:** `editora registry build <dir>` makes a registry of your own team's components. Others copy from it with `--registry <url>`.
- `editora mcp` lets AI coding tools (Claude Code, Cursor, VS Code, Windsurf) list, read and copy components ([AI usage](./ai-usage.md)).

See the [CLI reference](./reference/cli.md).

### Vue, Svelte, Angular and editor support

`@editora/ui-core` now ships:

- a **Custom Elements Manifest** (`custom-elements.json`) that Storybook, IDE plugins and documentation tools read;
- **Vue** (`@editora/ui-core/vue`) and **Svelte** (`@editora/ui-core/svelte`) template typings, so `vue-tsc` and `svelte-check` check attribute values and event handlers;
- **VS Code** HTML completion data (`html-custom-data.json`).

See [Vue, Svelte, Angular and plain HTML](./ui-core/frameworks.md).

### Theming

- **[Theme builder](./theming/theme-builder.mdx):** pick a brand colour, light or dark, radius, density and font, check the contrast, and copy the theme as React or CSS.
- **[Tailwind preset](./theming/tailwind.md):** utilities that read the theme tokens (`bg-ui-surface`, `text-ui-muted` …) for Tailwind v3 and v4.
- **Dark mode is checked:** every UI kit story in Storybook is now tested with axe in dark mode as well as light. That pass fixed contrast bugs in Dock, Animated list, Multi select, Toggle group and Number ticker.

Follow the [theming tutorial](./tutorials/theme-your-app.md).

### Fixes worth knowing

- **Touch:** the slider, the scroll-area thumbs and toast swipes work on touch screens. A long press opens a context menu on touch screens, iOS included (it has no `contextmenu` event), and lifting the finger no longer closes it.
- **Screen readers:** the select's list is named by its label, and toasts are announced through a live region that exists before they appear.
- **Packaging:** every package exports `./package.json`, for tools that read versions.
