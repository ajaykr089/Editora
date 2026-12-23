---
"@editora/version-diff": minor
"@editora/plugins": minor
"@editora/core": patch
---

Version diff no longer misses changes.

- It compared only the text, so new formatting, another link address, a heading level, a replaced picture or its alternative text were reported as "no changes". All of these are now found and described, and so are changes to lists, tables, alignment and other attributes.
- Changes are shown in the formatted document, in one text or side by side, with buttons to step through them and a view of only what changed. An earlier version is never drawn as HTML.
- A `getBaselineHtml` that fails is reported in the dialog, with a button to try again, instead of comparing with something else.
- The comparison is loaded when it is first opened.
- **Web component:** toolbar items can be named by the id the plugins document. `versionDiff` in `toolbar.items` was left out without a word before.
