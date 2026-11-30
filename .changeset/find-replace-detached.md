---
"@editora/find-replace": patch
"@editora/plugins": patch
---

`replaceAllInElement` replaced nothing in an element that is not on the page (built in code, or on a server with jsdom): it found the matches, then skipped each one as out of date. It now checks that a match is still inside the element instead. The find and replace panel was not affected.
