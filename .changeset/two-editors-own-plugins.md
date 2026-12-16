---
"@editora/react": patch
"@editora/plugins": patch
"@editora/core": patch
---

Two editors on one page no longer use each other's plugins. With two `<EditoraEditor>`s, a toolbar command ran the plugin instance of whichever editor registered that command last, so a comment added in the first editor was signed with the second editor's `currentUser` and reached its `onChange`, and the merge tag dialog listed the second editor's tags. Commands now run with the plugin instance of the editor they were clicked in, and keyboard shortcuts with the editor they were pressed in.

Plugins that listen to the whole page now tell editors apart too. Each editor root lists its plugins (React and `<editora-editor>` both do), and:

- mentions suggests each editor's own `items`, stays out of editors that don't use it, and destroying one editor's plugin no longer switches mentions off in the others;
- track changes records each editor's own `author`, turns on `enabledByDefault` only in the editors that use it, and destroying one editor's plugin no longer stops tracking in the others;
- comments pairs each editor with its own plugin instance (user, callbacks, storage key) instead of guessing by order.
