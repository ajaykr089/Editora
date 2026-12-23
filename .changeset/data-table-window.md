---
'@editora/ui-core': minor
'@editora/ui-react': minor
---

Tables of tens of thousands of rows: with `virtualize`, `server-side`, `total-rows` and the new `row-offset`, only the rows on screen are in the page. The table makes room for the others, asks for rows as it is scrolled, and keeps the selection by `data-id`. In React, `useVirtualRows(rows)` does it for you.
