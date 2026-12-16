---
"@editora/react": patch
---

An editor inside a `<form>` no longer submits that form when you use its toolbar. The toolbar and floating toolbar buttons (Bold, Undo, Link, lists, the "more" button and the rest) had no `type`, so the browser treated each one as a submit button. They are now `type="button"`; the form's own submit button still submits it.
