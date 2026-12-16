---
"@editora/plugins": patch
"@editora/core": patch
---

Dialogs and popups now close when their editor is removed from the page (a React unmount, a removed `<editora-editor>`). Before, a dialog left open covered the page until Escape was pressed. Some plugins also kept a listener that ate every Escape on the page, so the page's own Escape handling (closing its modal, for example) stopped working.

An open popup is closed the way a person would close it: with its own close or Cancel button, or with Escape, so its plugin tidies up after itself. The page's own handlers never see that click or key. A dialog nothing closes is removed. A reused popup, such as the table toolbar, is hidden until it is next opened.
