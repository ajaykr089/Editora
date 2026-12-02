---
"@editora/ui-core": patch
---

An alert whose body was plain text, such as `<ui-alert title="Saved">Your changes are live.</ui-alert>` (or `<Alert title="Saved">Your changes are live.</Alert>` in React), showed only the title: the body was rendered only when the alert had an element child. Text children now fill the description; whitespace-only content still leaves it out.
