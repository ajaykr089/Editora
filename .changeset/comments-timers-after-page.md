---
"@editora/comments": patch
"@editora/plugins": patch
---

Comments: the plugin no longer throws "document is not defined" when its delayed search for editors runs after the page is gone, which could fail a test run in which every test had passed.
