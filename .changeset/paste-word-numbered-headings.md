---
"@editora/paste-cleaner": patch
---

Numbered headings pasted from Word ("1. Scope" in a numbered Heading style) stay headings. They used to become list items, which lost the heading. The number is kept as text, since the list that numbered them is not kept.
