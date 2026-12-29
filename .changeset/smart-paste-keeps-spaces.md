---
'@editora/plugins': patch
'@editora/smart-paste': patch
---

Smart paste keeps the space beside a formatted word. Chrome and Safari copy it in a `<span>` of its own, which was removed as empty: "a **word** b" arrived as "a**word**b".
