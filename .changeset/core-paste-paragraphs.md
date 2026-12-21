---
"@editora/core": patch
---

Pasting several paragraphs (`paste.keepFormatting`) into the middle of a paragraph put them inside it; the browser then left the rest of the line outside any paragraph, with an empty one after it. The paragraph is now split at the caret, the first pasted paragraph joins the text before it and the last the text after it. A single pasted paragraph goes inline, and paragraphs pasted into a list item or table cell become lines.
