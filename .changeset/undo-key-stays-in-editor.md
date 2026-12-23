---
'@editora/react': patch
---

Undo and redo keys stay in the editor when there is nothing left to undo or redo. They went on to the browser's own undo, and in Firefox the caret was lost: typing did nothing until the next click.
