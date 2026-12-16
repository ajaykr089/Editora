---
"@editora/plugins": patch
"@editora/core": patch
---

Editors inside a shadow root (a web component) now see their own selection in Chrome. `window.getSelection()` reports only the shadow host there, so commands that read the selection acted as if nothing was selected. Mentions never opened its list, and a comment on selected text became a comment on the whole document. Editora now reads the shadow root's selection when the focus is in an editor inside one. On a page without shadow roots nothing changes. Mentions also notices focus inside a shadow root, so it works there.

In Safari the selection inside a shadow root is still not seen.
