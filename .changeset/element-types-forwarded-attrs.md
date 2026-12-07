---
"@editora/ui-core": patch
---

The Vue and Svelte types, the custom elements manifest and the VS Code HTML data now list every attribute of `ui-password-field`, `ui-listbox` and the other elements that take part of their attribute list from a shared constant or a base class. `label`, `name`, `required` and 130 more were missing, so editors offered no completion for them and strict template checks could reject them.
