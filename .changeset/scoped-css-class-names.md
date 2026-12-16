---
"@editora/core": patch
"@editora/react": patch
"@editora/plugins": patch
"@editora/themes": patch
"@editora/light-code-editor": patch
---

The editor's CSS no longer styles elements of the page it is on. Rules for generic class names reached any element on the page with that class: an element with `class="resize-handle"` became invisible, `.floating-toolbar` was restyled, and `.editor-container` turned into a dark monospace box. The same went for `.table-toolbar`, `.toolbar-section`, `.toolbar-divider`, `.toolbar-icon-btn`, `.search-match`, `.fold-indicator`, `.unsaved-changes`, `.new-comment-textarea` and the character dialog's `.char-*` classes. Generic animation names (`fadeIn`, `fadeInUp`, `slideUp`, `slideDown`, `spin`) could also replace, or be replaced by, the page's own animations with the same name.

- Editora's own elements keep their old classes, so your CSS that targets them still applies. Each also gets a prefixed class (`rte-table-toolbar`, `rte-table-toolbar-btn`, `rte-table-col-resize-handle`, `rte-floating-toolbar`, `rte-comment-new-textarea`, ...), and the shipped CSS now uses only the prefixed classes.
- Light code editor rules that matched none of its own elements (`.editor-container`, `.editor-line`, `.search-match`, `.fold-indicator`, `.bracket-match`, `.syntax-html-*`) are removed.
- The animation names are prefixed.
