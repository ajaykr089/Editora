---
'@editora/core': patch
'@editora/react': patch
---

Joining two blocks gives the moved text the look of the block it joins. Backspace at the start of a paragraph below a heading (or Delete at the end of the heading, or deleting a selection over both) left `<span style="font-size: 16px; color: rgb(51, 51, 51)">` around the text: small text in a heading, in a color that was wrong in the other color mode. Styles set on the text itself stay, also on bold text and links, and so does a color or size just chosen for typing. `rememberInlineStyles` takes the `inputType` of the event as an optional second argument.
