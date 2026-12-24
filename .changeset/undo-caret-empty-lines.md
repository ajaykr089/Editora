---
'@editora/plugins': patch
---

Undo and Redo put the caret back on an empty line. It jumped to the end of the text above, because the position was worked out from the text alone. Among several empty lines, or after a line break, it returns to the right one, and undoing a formatting change leaves the caret where it was instead of moving it to the end of the document.
