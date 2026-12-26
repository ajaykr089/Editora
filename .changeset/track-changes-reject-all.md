---
'@editora/plugins': patch
---

Track changes: "Reject all" takes back every suggestion. When one was made over another, such as leaving a list from an item that was itself a suggestion, the earlier one stayed. A list that was made a checklist becomes the list it was.

A change of several blocks is also taken back whole when a later command replaced the first of them. The others were left in the document twice.
