---
"@editora/ui-core": patch
"@editora/ui-sortable": patch
---

Sortable: while a move between two sortables waits for `before-change`'s `waitUntil`, the sortable the cards are leaving no longer says "1 item selected" for cards it no longer shows. Both show the selection the move will leave (none there, the arriving cards here), and the real selection comes back if the move is undone.
