---
"@editora/ui-core": patch
---

Components now use the theme's font. About 55 elements (fields, menus, tabs, stepper, toast, tree and others) hard-coded an Inter / IBM Plex Sans stack and ignored `typography.family`; they now read `--ui-font-family` and keep that stack as the fallback.
