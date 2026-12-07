---
"@editora/core": patch
---

In a dark `<editora-editor>`, content and panels that use the shared `--rte-color-*` tokens kept their light values, because core bundles only the light theme. A blockquote was near white with pale text, and the comments panel stayed white. The dark editor now sets those tokens to dark values, the same as `@editora/themes` dark.css, following the page's colours when the page is dark.
