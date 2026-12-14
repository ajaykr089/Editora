---
"@editora/comments": patch
"@editora/plugins": patch
---

Comments: the text a new comment is on stays marked while you write it. Once the comment field had the focus the selection was gone, and nothing in the document showed which passage the comment was for. The composer's range is now painted with the CSS Custom Highlight API (in the comment colour, `Mark` in forced colours) until the comment is posted, cancelled, switched to a note, or the panel is closed. Nothing is added to the document's HTML or undo history; browsers without the API show the quote in the form, as before.
