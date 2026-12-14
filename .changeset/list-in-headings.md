---
"@editora/plugin-list": patch
"@editora/plugins": patch
---

Lists: making a heading (or preformatted text) a list now gives valid HTML that keeps the heading. Chromium put the list inside the heading (`<h2><ul><li>…</li></ul></h2>`), which is not valid: loaded again, it left an empty heading and the items lost the heading's look. The list now comes out of the heading and each item keeps a heading of its own (`<ul><li><h2>…</h2></li></ul>`); two headings made one list become two items. Switching the list off gives the headings back, and a heading's `id` stays on the first block made from it.
