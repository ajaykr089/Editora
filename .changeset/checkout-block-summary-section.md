---
"@editora/ui-react": patch
"@editora/cli": patch
---

The checkout block (`editora add block-checkout`) put its order summary in an `<aside>`. On a page that wraps the block in `<main>`, as most do, axe reports `landmark-complementary-is-top-level`: a complementary landmark belongs at the top level, not inside the main content. The summary is now a `<section aria-labelledby="summary-title">`, still a named region screen readers can jump to.
