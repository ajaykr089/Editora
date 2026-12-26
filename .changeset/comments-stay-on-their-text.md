---
'@editora/plugins': patch
'@editora/comments': patch
---

Comments stay on the text they were put on. Commenting on text in several paragraphs, list items or table cells no longer splits them and puts one highlight around the pieces: each gets a highlight of its own, for the same comment, and links and suggestions are not cut in two. Text typed or pasted right behind a comment is not added to it any more, with track changes on as well, and Enter at the end of a comment no longer carries the highlight into the next paragraph. In Chrome and Safari, text typed after deleting all of a comment's text is not yellow any more.
