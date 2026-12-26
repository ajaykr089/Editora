---
'@editora/core': patch
'@editora/react': patch
---

Screen readers say that a read-only text is read-only: it was called disabled. An editor that started read-only and was unlocked is no longer called disabled, and is not locked again when `disabled` is taken away.
