---
'@editora/pdf': minor
'@editora/docx': minor
---

New `pause` option for writing long documents: it is called between blocks and pages, and may return a promise, so that the page can draw and answer clicks in the meantime. Throwing in it stops the work. PDF files are also finished faster.
