---
'@editora/plugins': patch
---

Track changes: deleting a mention strikes out the whole of it. Backspace took a letter out of the name instead, or marked the name inside the mention, which left an empty one behind when the deletion was accepted. Taking back the last letter typed after a mention, or after bold text, no longer takes the rest of that insertion with it.
