---
"@editora/core": patch
"@editora/react": patch
---

Edits a plugin makes and records itself are no longer rewritten or recorded twice.

- A plugin that cancels a keystroke (track changes) and makes the edit itself left the keystroke's undo snapshot pending: the next unrelated edit was recorded with the wrong starting point.
- An input event a plugin marks `editoraRecorded` is not sanitized again. Sanitizing only reordered attributes, but the rewrite replaced every node and put the caret back by character count, which could not tell the end of one paragraph from the start of the next: after a tracked Enter, typing went into the paragraph above.
