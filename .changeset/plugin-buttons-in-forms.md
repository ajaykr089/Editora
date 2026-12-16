---
"@editora/plugins": patch
"@editora/a11y-checker": patch
"@editora/anchor": patch
"@editora/code": patch
"@editora/code-sample": patch
"@editora/embed-iframe": patch
"@editora/emojis": patch
"@editora/math": patch
"@editora/merge-tag": patch
"@editora/preview": patch
"@editora/special-characters": patch
"@editora/spell-check": patch
"@editora/template": patch
"@editora/text-color": patch
---

Every button in the plugins' panels and dialogs now has a `type`. The accessibility checker, anchor, source code, code sample, embed, emoji, math, merge tag, preview, special characters, spell check, template and text colour plugins drew some buttons without one, and a button without a `type` submits the `<form>` it sits in. These dialogs open on the page body and the spell check panel's close button already stopped its own click, so no form was submitted in practice; the change keeps it that way wherever a panel is drawn.
