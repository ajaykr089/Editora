---
"@editora/themes": patch
"@editora/plugin-table": patch
"@editora/plugins": patch
---

Inline code and table headers are readable on a dark page. Inline `code` was a fixed light-grey chip (light text on it was invisible); it is now mixed from the page's colours, and code blocks keep their own background. Table header cells and the row hover use `--rte-color-bg-secondary` instead of a fixed `#f8f9fa`, which left white header cells under light text. Light pages look the same.
