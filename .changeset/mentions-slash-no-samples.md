---
"@editora/mentions": minor
"@editora/slash-commands": patch
"@editora/plugins": minor
---

Mentions show only your people.

- **There are no sample people any more** (John Doe and others appeared when nothing was configured). Without `items`, `search` or `api`, typing `@` opens nothing.
- An answer that comes late no longer replaces a newer one. When the search fails, the list says so (`errorText`).
- Enter, Tab and the arrow keys work as usual while nothing matches, and the lists leave text being composed (Japanese, Chinese, Korean) alone.
