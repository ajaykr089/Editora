---
title: Plugin Directory
description: Every Editora plugin, what it does and where it stops, with stacks to start from.
keywords: [editora, plugins, catalog, stacks, integrations]
---

# Plugin Directory

Every Editora plugin, what it does and where it stops, with stacks to start from.

## Plugin catalog

All 60 plugins are free and MIT licensed. "Good to know" says where a plugin stops, or what your app has to do.

### Review and working together

| Plugin | What it does | Good to know |
| --- | --- | --- |
| [`TrackChangesPlugin`](./track-changes.md) | Edits become suggestions with an author and a time, to accept or reject. A reviewer role can only suggest | Roles shape the editor; your server decides who may save what |
| [`CommentsPlugin`](./comments.md) | Threads on selected text, with replies and resolving | You store the threads |
| [`MentionPlugin`](./mentions.md) | `@` opens a list of people from a list, your search or your API | Notifying people is up to your server |
| [`VersionDiffPlugin`](./version-diff.md) | Shows what changed since an earlier version: text, formatting, links, tables, pictures | Keeps no history: you store the versions |
| [`ApprovalWorkflowPlugin`](./approval-workflow.md) | Draft, review and approval, with sign-offs tied to one exact text | Runs in the browser, so your server has to check the approval |
| [`CollaborationPlugin`](./collaboration.md) | Several people in one document at the same time (Yjs) | Needs a sync server you run |

### Checks on the content

| Plugin | What it does | Good to know |
| --- | --- | --- |
| [`A11yCheckerPlugin`](./a11y-checker.md) | 28 accessibility rules, each with the WCAG criterion where there is one, and fixes for many | Automatic checks find some problems, not all. A clean list is not WCAG conformance |
| [`LinkCheckerPlugin`](./link-checker.md) | Finds links that do not work, and helps fix them | Finding pages that are gone needs an endpoint on your server |
| [`SpellCheckPlugin`](./spell-check.md) | Underlines misspelled words, with suggestions and a personal dictionary | English is built in; you supply other dictionaries. No grammar |
| [`ContentRulesPlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/content-rules#readme) | Banned words, required headings, sentence length, readability, your own rules | The readability score is for English |
| [`DocSchemaPlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/doc-schema#readme) | Checks that a document has the sections it needs, in order, and adds missing headings | Looks at headings, not at what is written under them |
| [`PIIRedactionPlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/pii-redaction#readme) | Finds and redacts emails, phone numbers, US Social Security numbers, card numbers, IBANs, IP addresses, API keys and JWTs | Finds patterns only: not names, addresses or health details |
| [`TranslationWorkflowPlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/translation-workflow#readme) | Compares a translation with its source, segment by segment, and locks finished segments | Does not translate, and cannot judge a translation |

### Structured and reusable content

| Plugin | What it does | Good to know |
| --- | --- | --- |
| [`ConditionalContentPlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/conditional-content#readme) | Blocks shown for a condition, an audience or a language, with a preview | The saved document holds every branch: choose one on your server before you publish |
| [`DataBindingPlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/data-binding#readme) | Fields such as `{{user.firstName}}`, previewed with your data | Fill them in with `resolveDataBindings` when you publish |
| [`MergeTagPlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/merge-tag#readme) | Merge tags from your own categories, with a search | Your mail or print system fills them in |
| [`TemplatePlugin`](./template.md) | Insert a ready-made document or your own |  |
| [`BlocksLibraryPlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/blocks-library#readme) | A searchable list of your own reusable blocks | Empty until you give it blocks |
| [`CitationsPlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/citations#readme) | Inline citations and a bibliography in APA, MLA or Chicago author-date style | One general entry form (authors, year, title, source, address); no DOI lookup or reference-manager import |
| [`FootnotePlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/footnote#readme) | Footnotes, numbered for you |  |
| [`TocPlugin`](./table-of-contents.md) | A table of contents: links to the headings, kept up to date | No page numbers |

### Files, pasting and output

| Plugin | What it does | Good to know |
| --- | --- | --- |
| [`DocumentManagerPlugin`](./document-manager.md) | Opens Word files; saves Word and PDF with real text, in the browser | `.docx` only. For a PDF in other scripts, pass a font; Arabic, Hebrew, Thai and the Indic scripts are not supported yet |
| [`SmartPastePlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/smart-paste#readme) | Cleans pastes from Word, Google Docs and web pages, with three levels of cleaning |  |
| [`PreviewPlugin`](./preview.md) | Shows the document as readers will see it |  |
| [`PrintPlugin`](./print.md) | Prints the document without the editor around it |  |
| [`PageBreakPlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/page-break#readme) | Page breaks, kept in print, Word and PDF |  |

### Media and special content

| Plugin | What it does | Good to know |
| --- | --- | --- |
| [`MediaManagerPlugin`](./media-manager.md) | Images, video and audio: library, uploads, image editing, captions | You supply the storage; without it, files are kept in the document |
| [`EmbedIframePlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/embed-iframe#readme) | A web page in the document | The other site decides whether it can be embedded |
| [`TablePlugin`](./table.md) | Tables: rows, columns, merging, resizing, header rows | No sorting or formulas |
| [`MathPlugin`](./math.md) | Formulas in LaTeX or MathML, with a preview | Font files come from a CDN unless you host them |
| [`CodeSamplePlugin`](./code-sample.md) | Code blocks in 24 languages | Colours need Prism on your page |
| [`EmojisPlugin`](./emojis.md) | Emoji picker with search |  |
| [`SpecialCharactersPlugin`](./special-characters.md) | Symbols and special characters |  |
| [`LinkPlugin`](./link.md) | Links |  |
| [`AnchorPlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/anchor#readme) | Named places to link to |  |

### Writing faster

| Plugin | What it does |
| --- | --- |
| [`SlashCommandsPlugin`](./slash-commands.md) | `/` opens a menu of blocks and your own commands |
| [`MarkdownShortcutsPlugin`](./markdown-shortcuts.md) | `## `, `- `, `**bold**` and more format as you type |
| [`FindReplacePlugin`](./find-replace.md) | Find and replace, with match case, whole words and regular expressions |
| [`FormatPainterPlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/format-painter#readme) | Copies formatting from one place to another |
| [`HistoryPlugin`](./history.md) | Undo and redo |
| [`CodePlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/code#readme) | The HTML source, with highlighting, line numbers, search and folding |
| [`FullscreenPlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/fullscreen#readme) | The editor over the whole window |

### Formatting

| Plugin | What it does |
| --- | --- |
| [`BoldPlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/bold#readme) | Bold |
| [`ItalicPlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/italic#readme) | Italic |
| [`UnderlinePlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/underline#readme) | Underline |
| [`StrikethroughPlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/strikethrough#readme) | Strikethrough |
| [`ClearFormattingPlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/clear-formatting#readme) | Clear formatting |
| [`HeadingPlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/heading#readme) | Paragraph and heading levels |
| [`BlockquotePlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/blockquote#readme) | Block quotes |
| [`ListPlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/list#readme) | Bulleted and numbered lists |
| [`ChecklistPlugin`](./checklist.md) | Checklists (task lists) |
| [`TextAlignmentPlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/text-alignment#readme) | Text alignment |
| [`IndentPlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/indent#readme) | Indent and outdent |
| [`DirectionPlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/direction#readme) | Left-to-right and right-to-left text |
| [`LineHeightPlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/line-height#readme) | Line spacing |
| [`FontFamilyPlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/font-family#readme) | Font family |
| [`FontSizePlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/font-size#readme) | Font size |
| [`TextColorPlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/text-color#readme) | Text colour |
| [`BackgroundColorPlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/background-color#readme) | Background (highlight) colour |
| [`CapitalizationPlugin`](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/capitalization#readme) | Change the case of the selected text |

## Recommended Stacks

### Blog editor

- `MediaManagerPlugin`
- `CodeSamplePlugin`
- `TemplatePlugin`
- `LinkPlugin`

### Technical documentation

- `CodeSamplePlugin`
- `TablePlugin`
- `MathPlugin`
- `SpecialCharactersPlugin`

### Collaborative workspace

- `CommentsPlugin`
- `HistoryPlugin`
- `DocumentManagerPlugin`
- `PreviewPlugin`

## Import Patterns

```ts
import { CodeSamplePlugin, TablePlugin } from "@editora/plugins";
```

```ts
import { CodeSamplePlugin } from "@editora/plugins/code-sample";
import { TablePlugin } from "@editora/plugins/table";
```

## Merge Tag Runtime Configuration

```ts
import { MergeTagPlugin } from "@editora/plugins";

const mergeTag = MergeTagPlugin({
  categories: [
    {
      id: "CUSTOMER",
      name: "Customer",
      tags: [
        { key: "first_name", label: "First Name", value: "{{customer.first_name}}", preview: "John" },
        { key: "email", label: "Email", value: "{{customer.email}}", preview: "john@acme.com" }
      ]
    },
    {
      id: "ORDER",
      name: "Order",
      tags: [
        { key: "id", label: "Order ID", value: "{{order.id}}", preview: "#A-1024" }
      ]
    }
  ],
  defaultCategory: "CUSTOMER",
  dialog: {
    title: "Insert Variable",
    searchPlaceholder: "Search variables...",
    emptyStateText: "No variables found",
    cancelText: "Close",
    insertText: "Insert",
    showPreview: true
  },
  tokenTemplate: "{value}" // supports {key} {label} {category} {value}
});
```
