---
'@editora/rich-text-convert': patch
---

Reading Markdown no longer slows to a crawl on a long paragraph with many marks that never close, such as stray `*` or `<b>`: 100 KB of them took up to a minute, and now takes less than a tenth of a second. The result is the same.
