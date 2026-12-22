---
"@editora/template": minor
"@editora/plugins": minor
"@editora/core": patch
---

Templates are safe to load from a server, and keep their formatting.

- **Security:** the preview showed a template's HTML, name and description without sanitizing them, so a template written by someone else could run a script when it was selected. The preview is now sanitized like the inserted template, and names are only shown as text.
- Images, rules, h5 and h6, code, alignment and other styles are no longer lost on insertion. `sanitizeTemplate()` keeps them too; scripts, event handlers, script URLs, style sheets and form controls are still removed.
- A template inserted from a list goes after the list, and from a table cell into the cell; before, it could break either. It replaces an empty paragraph, and the caret ends up in its last line.
- The template goes into the editor whose toolbar was used, whatever is selected in another one.
- New dialog: list and preview side by side, usable from the keyboard, and a full-width sheet on phones. Its styles no longer change other dialogs.
