---
'@editora/core': patch
'@editora/react': patch
---

Undo puts dragged text back in Safari. Only the drop was recorded there, so after dragging a selection to another place no number of undos returned it to where it was.
