---
"@editora/content-a11y": minor
---

Three new checks: content placed straight in a list outside its items (`list-structure`), lists with no items (`list-empty`), and buttons and form fields without a name (`control-name`). Each comes with a fix. If you fail a build on errors, the first and the last can report problems that passed before; turn a rule off with `rules: { 'control-name': 'off' }`.
