---
'@editora/core': minor
'@editora/react': patch
'@editora/plugins': patch
'@editora/smart-paste': patch
'@editora/blocks-library': patch
---

Joining two blocks no longer loses text in Firefox. With Backspace at the start of a paragraph below a heading (or Delete at the end of the heading), Firefox kept the text up to the first bold word, link or other inline element and deleted the rest of the line. The same happened between a list and a paragraph, and when a selection over two kinds of blocks was deleted, cut, dragged away, typed over or replaced by a paste, with the smart paste plugin and `insertBlockSnippet` of the blocks library too. The editor now makes these joins itself in Firefox, as one undo step with the caret at the join. Other browsers are not affected. For editors built on the core package: `keepTextInFirefoxJoin` and `joinSelectedBlocks` are exported.
