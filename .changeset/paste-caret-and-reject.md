---
'@editora/core': patch
'@editora/plugins': patch
---

After a list is pasted with its formatting, typing goes on at the end of the list; after a table, on the line below it. The text could end up outside every paragraph. One paragraph pasted into an empty web component is a paragraph.

Track changes: rejecting text that was typed or pasted on an empty line leaves the line. A table, or a list or heading in the place of an empty line, is tracked as a block and goes away whole when it is rejected; parts of it stayed behind.
