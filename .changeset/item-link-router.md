---
"@editora/ui-core": patch
"@editora/ui-react": patch
---

A linked `ui-item` (`<Item href>`) now asks before the browser follows it, with the same cancelable `navigate` event as Sidebar, Breadcrumb and link Button, so `<NavigationProvider>` or your own `navigate` listener can route it. In a single-page app every click on one used to load the whole page again. `aria-current` on the item is now passed on to its link, so screen readers say which entry is the current page.
