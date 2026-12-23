---
'@editora/core': patch
---

The `<editora-editor>` element is defined as soon as the package is imported. Calling `editor.setConfig()` right after the import, as the READMEs show, threw "setConfig is not a function".
