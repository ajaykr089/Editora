---
'@editora/plugins': patch
---

Undo back to an empty document puts the caret inside the empty paragraph. It was in front of it, and Firefox then typed outside the paragraph ("A<p><br></p>").
