---
"@editora/a11y-checker": patch
"@editora/anchor": minor
"@editora/approval-workflow": patch
"@editora/blocks-library": minor
"@editora/citations": minor
"@editora/code-sample": minor
"@editora/code": minor
"@editora/conditional-content": minor
"@editora/content-rules": minor
"@editora/data-binding": minor
"@editora/doc-schema": minor
"@editora/embed-iframe": minor
"@editora/emojis": minor
"@editora/plugin-link": minor
"@editora/math": minor
"@editora/media-manager": minor
"@editora/merge-tag": minor
"@editora/pii-redaction": minor
"@editora/preview": minor
"@editora/smart-paste": minor
"@editora/special-characters": minor
"@editora/spell-check": patch
"@editora/template": minor
"@editora/translation-workflow": minor
"@editora/version-diff": minor
"@editora/plugins": minor
---

Every plugin panel and dialog shares one design.

- One accent, taken from the theme's `--rte-color-primary`, one header, one close button and one set of icons, in light and dark.
- Side panels sit beside the text, as comments does, and become a sheet at the bottom of a phone. They no longer cover the toolbar or the text.
- Dialogs become a sheet on a phone too.
- Internal names and shortcut lists are gone from the panels. Labels that nothing shows any more are marked `@deprecated`.
- Emoji and special characters can be picked with the arrow keys, and Enter in the search inserts the first match.
