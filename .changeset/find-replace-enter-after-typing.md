---
"@editora/find-replace": patch
"@editora/plugins": patch
---

Find and replace: pressing Enter in the Replace field right after typing in the Find field (within the 60 ms before the search runs) replaced a match of the previous search, so it could change the wrong text. It now runs the typed search first and replaces a match of that, as Enter in the Find field already did.
