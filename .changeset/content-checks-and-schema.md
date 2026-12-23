---
"@editora/content-rules": minor
"@editora/doc-schema": patch
"@editora/plugins": minor
---

Content rules and document schema report what is really wrong.

- Banned words match whole words, in any alphabet. Sentences end with their paragraph, so a list is no longer one long sentence.
- The readability score is for English only; other languages are not scored.
- A custom rule that fails is logged instead of hidden. The checks can be run in a read-only editor.
- Missing sections are inserted between blocks, never inside a list or table. The title and subheadings are not reported as unknown.
- The list of schema issues can be used with the keyboard.
