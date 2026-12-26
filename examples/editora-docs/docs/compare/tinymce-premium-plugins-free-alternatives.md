---
title: "TinyMCE premium plugins: free alternatives for each (2026)"
description: "Each of TinyMCE's 36 premium plugins, from Comments and PowerPaste to Export to Word and PDF, with a free MIT equivalent where Editora has one, and the gaps where it doesn't."
sidebar_label: "TinyMCE premium plugins, free"
keywords: [tinymce premium plugins, tinymce premium plugins free, tinymce powerpaste alternative, tinymce comments free, tinymce export to word free, tinymce export pdf free, tinymce alternative]
---

# TinyMCE premium plugins: free alternatives

TinyMCE's open-source core is free, but 36 of its plugins are premium: they need a paid plan, and some are paid add-ons on top of it. This page lists each one and says whether [Editora](../intro.md), a free MIT editor, has an equivalent. Where it has no equivalent, or only a smaller one, the page says that too.

:::note Checked in December 2026
Each ✅ links to the page or README that shows how the plugin works and where it stops. TinyMCE's plugin list and plans are from its own [plugin list](https://www.tiny.cloud/docs/tinymce/latest/plugins/) and [pricing](https://www.tiny.cloud/pricing/) pages on 16 December 2026. The Editora column was checked against the code on 23 December 2026. TinyMCE's plans are Free, Essential, Professional and Enterprise; "Essential+" below means all three paid plans. Where TinyMCE's plan cards and its comparison table disagree, we give the add-on price from the table. Vendors change both; check before you decide.
:::

## The short answer

- **Free in Editora:** comments, suggested edits (track changes), mentions, Word import and export, PDF export, cleaning pasted Word and Google Docs content, email-ready HTML, an accessibility checker, case change, format painter, math, merge tags, templates, checklists, footnotes, a table of contents, a link checker, an HTML source editor, image editing, page embeds and AI rewriting. They do the same job; they are not copies, so the options and the markup differ.
- **Free but smaller:** revision history (Editora compares two versions, it doesn't keep a history), spell checking (an English dictionary is built in; for other languages you supply one) and media embeds (YouTube and Vimeo are built in; you add other services).
- **No equivalent in Editora:** sortable tables with row numbers, advanced typography, spelling autocorrect, permanent pen, full-page HTML editing and the hosted file managers.

The editor itself costs nothing either: no license key, no editor-load metering and no "Powered by" link.

## Plugin by plugin

### Collaboration

| TinyMCE premium plugin | TinyMCE plan | Free in Editora |
| --- | --- | --- |
| Comments | Professional, Enterprise | ✅ [Comments plugin](../plugins/comments.md): threads, replies, resolve, anchored to text. [Tutorial](../tutorials/react-editor-comments-track-changes.md) |
| Suggested Edits | Enterprise (add-on on Professional) | ✅ [Track changes plugin](../plugins/track-changes.md): suggestions with author and time, accept or reject, and a reviewer role that can only suggest. [Tutorial](../tutorials/react-editor-comments-track-changes.md) |
| Mentions | Essential+ | ✅ [Mentions plugin](../plugins/mentions.md): people from a list, your own search or your API |
| Revision History | Professional (add-on), Enterprise | ⚠️ [Version diff plugin](../plugins/version-diff.md) compares the text, formatting and structure with an earlier version, side by side or inline. It keeps no history: you store the versions. |

### Word, PDF, email and pasting

| TinyMCE premium plugin | TinyMCE plan | Free in Editora |
| --- | --- | --- |
| Export to Word | paid plans; usage-priced add-on from $39 a month | ✅ [`@editora/docx`](../content-tools/docx.md) writes .docx in the browser or on your server |
| Import from Word | paid plans; usage-priced add-on from $39 a month | ✅ [`@editora/docx`](../content-tools/docx.md) reads .docx |
| Export to PDF | paid plans; usage-priced add-on from $29 a month | ✅ [`@editora/pdf`](../content-tools/pdf.md): real text, tagged for screen readers, no server needed. It passes PDF/UA-1 when you give it a font to embed. Arabic, Thai and the Indic scripts also need the free `harfbuzzjs` package |
| PowerPaste | Professional, Enterprise | ✅ [`@editora/paste-cleaner`](../content-tools/paste-cleaner.md) cleans pastes from Word, Google Docs, Sheets and web pages. The [smart paste plugin](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/smart-paste#readme) uses it for Word and Google Docs and lets the writer choose how much of the look to keep |
| Markdown | Essential+ | ✅ Pasted Markdown becomes formatting ([paste cleaner](../content-tools/paste-cleaner.md)), and [Markdown shortcuts](../plugins/markdown-shortcuts.md) format as you type |
| Inline CSS | Essential+ | ✅ [`@editora/email-html`](../content-tools/email-html.md) turns editor HTML into email-client-safe HTML |

### Accessibility and writing

| TinyMCE premium plugin | TinyMCE plan | Free in Editora |
| --- | --- | --- |
| Accessibility Checker | Professional, Enterprise | ✅ [Accessibility checker plugin](../plugins/a11y-checker.md): 28 rules, with fixes for many. Automatic checks find some problems, not all; [`@editora/content-a11y`](../content-tools/content-a11y.md) runs the same checks on a server or in CI |
| Spell Checker | Professional, Enterprise | ⚠️ [Spell check plugin](../plugins/spell-check.md): runs in the browser with a built-in English dictionary and a personal one; for other languages you supply the dictionary. The browser's own spell check also works |
| Spelling Autocorrect | Professional, Enterprise | ❌ |
| Advanced Typography | Professional, Enterprise | ❌ |
| Link Checker | Essential+ | ✅ [Link checker plugin](../plugins/link-checker.md): finds mistyped and empty addresses in the browser. Finding pages that are gone needs a small endpoint on your server, which the package includes |
| TinyMCE AI (Chat, Quick Actions, Review) | paid plans; add-on from $133 a month | ✅ [`@editora/ai-review`](../content-tools/ai-review.md): AI rewrites as accept-or-reject suggestions, with your own model or key (OpenAI-compatible APIs, Ollama). [`@editora/agent`](https://github.com/ajaykr089/Editora/tree/main/packages/agent#readme) has a chat panel that edits through suggestions. No model is included |

### Editing tools

| TinyMCE premium plugin | TinyMCE plan | Free in Editora |
| --- | --- | --- |
| Case Change | Essential+ | ✅ [Capitalization plugin](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/capitalization#readme): lowercase, UPPERCASE, Title Case |
| Format Painter | Essential+ | ✅ [Format painter plugin](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/format-painter#readme) |
| Math | paid plans; add-on, $79 a month | ✅ [Math plugin](../plugins/math.md): LaTeX or MathML with a live preview |
| Merge Tags | Essential+ | ✅ [Merge tag plugin](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/merge-tag#readme): your own tags and categories, with a search |
| Templates | Essential+ | ✅ [Template plugin](../plugins/template.md) |
| Checklist | Essential+ | ✅ [Checklist plugin](../plugins/checklist.md) |
| Footnotes | Essential+ | ✅ [Footnote plugin](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/footnote#readme): numbered and renumbered for you |
| Table of Contents | Essential+ | ✅ [Table of contents plugin](../plugins/table-of-contents.md): follows the headings as they change; no page numbers |
| Enhanced Tables (sorting, row numbering) | Essential+ | ❌ The [table plugin](../plugins/table.md) has resizing and merging, but no sorting or row numbers |
| Enhanced Code Editor | Essential+ | ✅ [Source view plugin](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/code#readme): the HTML with syntax highlighting, line numbers, search, folding and matching brackets |
| Full Page HTML | Essential+ | ❌ |
| Permanent Pen | Essential+ | ❌ |

### Media and files

| TinyMCE premium plugin | TinyMCE plan | Free in Editora |
| --- | --- | --- |
| Image Editing | Essential+ | ✅ The [media manager](../plugins/media-manager.md) rotates, flips, crops and scales images. It has no colour or brightness controls |
| Page Embed | Essential+ | ✅ [Embed plugin](https://github.com/ajaykr089/Editora/tree/main/packages/plugins/embed-iframe#readme): any https page in an iframe |
| Enhanced Media Embed | Essential+ | ⚠️ The [media manager](../plugins/media-manager.md)'s Embed tab knows YouTube and Vimeo links; you add other services yourself |
| MoxieManager, Tiny Drive | separate products | ⚠️ The [media manager](../plugins/media-manager.md) has a library, uploads with progress, and search, connected to your own storage. Editora doesn't host files. |
| Media Optimizer (Uploadcare) | add-on, from $89 a month | ❌ |

## When TinyMCE is still the better choice

- You need one of the ❌ rows above, and you don't want to build it.
- You want a vendor's paid support, an SLA, and a long track record. TinyMCE is about 20 years old, with far more users and integrations.
- Your content relies on TinyMCE-specific markup or plugins you can't replace.

## Moving from TinyMCE

Both editors store HTML, so your saved content loads as it is. Swap the editor in one place, check how your stored HTML looks, then move the rest. Start with the [quick start](../getting-started/quick-start.md), and see [TinyMCE alternatives](./tinymce-alternatives.md) for how Editora compares with CKEditor 5, Tiptap, Lexical and Quill.

## Sources

- TinyMCE plugins (open-source and premium): [tiny.cloud/docs/tinymce/latest/plugins](https://www.tiny.cloud/docs/tinymce/latest/plugins/)
- TinyMCE plans and add-on prices: [tiny.cloud/pricing](https://www.tiny.cloud/pricing/), [tiny.cloud/tinymce/features](https://www.tiny.cloud/tinymce/features/)
- Editora plugins: [plugin directory](../plugins/plugin-directory.md)

Something out of date or wrong? [Open an issue](https://github.com/ajaykr089/Editora/issues) and we'll correct it.
