---
"@editora/print": patch
"@editora/preview": patch
"@editora/plugin-fullscreen": patch
"@editora/plugins": patch
---

Print, Preview and Fullscreen act on the editor they were started from, work in a read-only editor, and keep the styles of the content. Scripts in the content are left out. Escape leaves full screen after an open dialog has had it, and an editor that is removed does not leave the page locked.
