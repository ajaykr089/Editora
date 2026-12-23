---
'@editora/core': patch
'@editora/react': patch
---

Safari: the first text typed into an empty editor goes into a paragraph. It was put in front of an empty one ("Hi<p><br></p>"), and Enter then put a paragraph inside a paragraph. Text composed with an input method, such as Japanese, starts in a paragraph too.
