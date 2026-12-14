---
"@editora/core": patch
"@editora/themes": patch
"@editora/markdown-editor": patch
---

On an Editora UI page in dark mode (`applySystemTheme`, which sets `data-ui-mode="dark"`), the editor's shared `--rte-color-*` tokens follow the page's colours. The default theme's toolbar and content already went dark there, but the markdown editor's frame, preview and source pane, and plugin panels that read those tokens, stayed white. Editors with the dark or acme theme keep their own palette.
