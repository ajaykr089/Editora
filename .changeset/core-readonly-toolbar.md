---
"@editora/core": patch
---

A read-only `<editora-editor>` can no longer be changed from its toolbar. `readonly` stopped typing, but every toolbar button stayed enabled, and the commands plugins run (lists, blockquote, tables, clear formatting, undo and redo, page breaks, footnotes, and the inserts of the link, image, emoji and other dialogs) still changed the content. Read-only now disables the toolbar buttons that edit and refuses those commands from `execCommand()` too; print, preview, fullscreen and export keep working. `disabled` is unchanged.
