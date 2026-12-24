---
'@editora/plugins': patch
---

Track changes no longer joins the wrong paragraphs. Rejecting paragraphs that were pasted or typed at the start of a paragraph joined that paragraph to the one before, and so did accepting a deletion that ran from the start of one paragraph into the next. A heading that paragraphs were added in front of also stays a heading when they are rejected.
