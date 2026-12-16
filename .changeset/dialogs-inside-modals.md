---
"@editora/plugins": patch
"@editora/core": patch
---

Editor dialogs and popups now work when the editor is inside a modal. They used to be added to `document.body`, so:

- in a native `<dialog>` opened with `showModal()` they were behind the dialog and could not be clicked or focused;
- in a modal that keeps the focus inside itself (Bootstrap, MUI, Headless UI, Radix and shadcn, `ui-drawer`, `ui-alert-dialog`) you could not type in them, because the modal took the focus back.

When the editor is inside a modal (`<dialog>` opened as modal, `aria-modal="true"`, or `role="dialog"`), its dialogs, menus, suggestion lists and toolbars now open inside that modal. They show in the top layer, so a modal panel that clips its content does not cut them off. Outside a modal nothing changes. Escape in an editor dialog closes that dialog and leaves the modal open.
