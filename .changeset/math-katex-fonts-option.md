---
"@editora/plugins": minor
---

The math plugin no longer links KaTeX's stylesheet from jsDelivr. The whole stylesheet already ships with the plugin and now goes into the page as a `<style>` that carries your CSP nonce. A strict `style-src` used to block the CDN stylesheet.

Only KaTeX's font files are fetched now, when a formula is shown. A new `fonts` option says where they come from: the URL of a folder you serve them from, or `false` for none (formulas are then laid out in the page's serif font). The default is still jsDelivr, for the installed KaTeX version. With `<editora-editor>`, use `pluginConfig: { math: { fonts: false } }`.
