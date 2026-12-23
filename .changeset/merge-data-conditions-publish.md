---
"@editora/merge-tag": minor
"@editora/data-binding": minor
"@editora/conditional-content": minor
"@editora/plugins": minor
"@editora/core": patch
---

Merge tags, data tokens and conditional blocks can be published.

- **New:** `resolveDataBindings(html, data)` fills in the values and `resolveConditionalContent(html, reader)` keeps the branches for one reader, on your server or in the browser, by the same rules as the previews.
- **A preview was saved as the document**: one reader's values took the place of the tokens. Previews are never saved now.
- Conditions with `&&`, `||`, `!` and brackets are read properly, and the dialog says why one cannot be read.
- **There are no sample merge tags any more.** Without `tags` or `categories` the dialog says that none have been set up. They used to offer "First Name" and others that nothing would replace.
- Enter inserts one merge tag, not two.
