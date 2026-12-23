---
'@editora/ui-core': patch
---

Closing a dialog, alert dialog, drawer, popover, menu, colour picker or command palette gives focus back to the
`<ui-button>` that opened it. Focus went to the top of the page instead, so a keyboard user lost their place. Calling
`focus()` on a component such as `<ui-button>` now focuses the control in it.
