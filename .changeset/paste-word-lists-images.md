---
"@editora/paste-cleaner": minor
---

Word pastes keep more of what was copied.

- Pictures: Word points its HTML at files on the author's computer (`file:///.../clip_image001.png`), so they were dropped. `cleanPaste` takes the clipboard's RTF as a new `rtf` input and gives those pictures their data from it. `attachPasteCleaner` and the Editora plugin read the RTF themselves, only when the HTML points at local files. Shapes and text boxes Word draws as images are left out.
- Bold marked `mso-bidi-font-weight: normal` (normal only for right-to-left text) was dropped as if it were Google Docs' non-bold wrapper.
- A paragraph that continues a list item (same indent, no bullet) stays in that item. It used to end the list.
- A numbered list starts at the number Word showed (`start`).
- A level Word skips is kept as depth, under an item with no marker, and the numbers after it are kept (`value`).
- Empty bookmark ends between list paragraphs no longer split a list in two, so sub-items stay under their item.
- Items Word wrote as a real `<ul>` between list paragraphs are nested with them.
- A short line in Word's default size is no longer made a heading when the rest of the copy is set smaller by hand.
- Google Docs lists with skipped levels keep their numbers the same way.
