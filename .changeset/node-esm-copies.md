---
"@editora/a11y-checker": patch
"@editora/anchor": patch
"@editora/approval-workflow": patch
"@editora/background-color": patch
"@editora/blocks-library": patch
"@editora/capitalization": patch
"@editora/checklist": patch
"@editora/citations": patch
"@editora/clear-formatting": patch
"@editora/code": patch
"@editora/code-sample": patch
"@editora/collaboration": patch
"@editora/comments": patch
"@editora/conditional-content": patch
"@editora/content-rules": patch
"@editora/core": patch
"@editora/data-binding": patch
"@editora/direction": patch
"@editora/doc-schema": patch
"@editora/document-manager": patch
"@editora/embed-iframe": patch
"@editora/emojis": patch
"@editora/find-replace": patch
"@editora/font-family": patch
"@editora/font-size": patch
"@editora/footnote": patch
"@editora/format-painter": patch
"@editora/icons": patch
"@editora/indent": patch
"@editora/light-code-editor": patch
"@editora/line-height": patch
"@editora/markdown-editor": patch
"@editora/markdown-shortcuts": patch
"@editora/math": patch
"@editora/media-manager": patch
"@editora/mentions": patch
"@editora/merge-tag": patch
"@editora/page-break": patch
"@editora/performance": patch
"@editora/pii-redaction": patch
"@editora/plugin-blockquote": patch
"@editora/plugin-bold": patch
"@editora/plugin-fullscreen": patch
"@editora/plugin-heading": patch
"@editora/plugin-history": patch
"@editora/plugin-italic": patch
"@editora/plugin-link": patch
"@editora/plugin-list": patch
"@editora/plugin-table": patch
"@editora/plugins": patch
"@editora/preview": patch
"@editora/print": patch
"@editora/react": patch
"@editora/react-icons": patch
"@editora/slash-commands": patch
"@editora/smart-paste": patch
"@editora/special-characters": patch
"@editora/spell-check": patch
"@editora/strikethrough": patch
"@editora/template": patch
"@editora/text-alignment": patch
"@editora/text-color": patch
"@editora/themes": patch
"@editora/toast": patch
"@editora/track-changes": patch
"@editora/translation-workflow": patch
"@editora/ui-core": patch
"@editora/ui-editor": patch
"@editora/ui-react": patch
"@editora/ui-sortable": patch
"@editora/version-diff": patch
---

Plain Node can now import every package, on any Node version from 16 to the newest release. Until now the ES build
was published only as `.js` in packages that also ship CommonJS, so Node read it as CommonJS: `import` failed on
Node 16, 18 and 20.0-20.18, and newer Nodes only managed by guessing from the syntax. Each ES file now also ships as
an `.mjs` copy, and the `import` condition points Node at it.

Nothing changes for apps that use a bundler: a new `module` condition, ahead of `import`, keeps webpack (4 and 5),
Vite, esbuild, Rollup and Next.js on exactly the `.js` files they used before. The `module` and `main` fields,
`require`, and every existing file path (CDN links and import maps included) are unchanged.
