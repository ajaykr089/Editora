---
'@editora/plugins': patch
'@editora/collaboration': patch
---

Redo and cut-and-paste no longer lose text when others have the document open. Text that came back in a later step than the one that removed it was taken for text someone else had deleted, and was deleted again for everyone.
