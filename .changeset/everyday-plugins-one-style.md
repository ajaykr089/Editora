---
"@editora/font-size": patch
"@editora/font-family": patch
"@editora/text-color": patch
"@editora/background-color": patch
"@editora/strikethrough": patch
"@editora/clear-formatting": patch
"@editora/plugin-blockquote": patch
"@editora/checklist": patch
"@editora/plugin-bold": patch
"@editora/plugin-italic": patch
"@editora/plugins": patch
---

Fonts, sizes, colours and formatting change the selected words, the same in every browser.

- Changing the font, size or colour of part of some words that had one before no longer changes the words around them.
- Font size works in Firefox, where it did nothing.
- Strikethrough can be turned on before typing in Safari.
- Clear Formatting clears only the selected words, not everything in the tag around them.
- The words stay selected after a quote, checklist or colour, so the next command works on them.
- The spans from earlier changes no longer pile up inside each other.
