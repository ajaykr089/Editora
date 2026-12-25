---
'@editora/rich-text-convert': patch
---

Reading Markdown no longer slows to a crawl on a long paragraph with many marks that never close, such as stray `*` or `<b>`: 100 KB of them took up to a minute, and now takes less than a tenth of a second. The result is the same.

A paragraph that starts like a numbered list ("1. one") is written as `1\. one`. It was written as `\1. one`, which shows the backslash.
