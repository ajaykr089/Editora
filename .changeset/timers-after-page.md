---
'@editora/plugins': patch
'@editora/core': patch
---

Delayed work in the plugins no longer throws when the page is gone by the time it runs. A test run in which every test
passed could fail with "document is not defined" after its test environment was removed.
