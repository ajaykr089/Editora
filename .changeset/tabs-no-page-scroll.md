---
"@editora/ui-core": patch
---

Tabs no longer scroll the page. Keeping the selected tab visible used `scrollIntoView()`, which scrolls every scrollable ancestor too, so a page with tabs below the fold jumped down to them on load and on every resize. Only the tab strip scrolls now.
