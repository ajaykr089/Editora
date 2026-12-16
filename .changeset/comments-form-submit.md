---
"@editora/plugins": patch
"@editora/comments": patch
---

Comments: posting or editing a comment no longer runs the submit handler of a `<form>` the editor sits in. The comment box is a small form of its own inside the editor, and its submit event bubbled up to the page's form, so a page that saves on submit saved (or navigated) every time someone posted a comment. The event now stops at the comment form.
