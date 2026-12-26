---
'@editora/plugins': patch
---

Track changes: rejecting a change that split a paragraph, such as a picture put in the middle of it, takes all of it back when something else was added between the halves since. The second half stayed behind, so its text was there twice. Return in a list that was turned into paragraphs, or in any other changed block, no longer makes a rejected change come back once for each line.
