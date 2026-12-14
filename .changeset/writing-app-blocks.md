---
"@editora/cli": minor
---

Five blocks for writing apps, copied with `npx @editora/cli add <name>` like the other blocks: `block-document-editor`
(a title, the editor with a full toolbar and Markdown shortcuts, word count and autosave), `block-notes` (a searchable
notes list beside the editor, kept in localStorage), `block-post-editor` (a CMS post: title, an address that follows
it, excerpt, body, status, publish time and tags, checked before saving), `block-email-composer` (recipients, subject
and preview text, a sandboxed preview of the email-safe HTML from @editora/email-html with its warnings, and the HTML
and text parts handed to onSend) and `block-docx` (open or drop a Word file onto the editor and download it as .docx,
with @editora/docx). They import the editor's stylesheets themselves, and the CLI installs the packages each needs.
