---
"@editora/core": minor
"@editora/react": minor
"@editora/plugins": minor
"@editora/approval-workflow": patch
"@editora/blocks-library": patch
"@editora/citations": patch
"@editora/collaboration": patch
"@editora/comments": patch
"@editora/conditional-content": patch
"@editora/content-rules": patch
"@editora/doc-schema": patch
"@editora/find-replace": patch
"@editora/markdown-shortcuts": patch
"@editora/media-manager": patch
"@editora/mentions": patch
"@editora/pii-redaction": patch
"@editora/slash-commands": patch
"@editora/smart-paste": patch
"@editora/track-changes": patch
"@editora/translation-workflow": patch
"@editora/ai-review": patch
"@editora/agent": patch
"@editora/authorship": patch
"@editora/content-a11y": patch
"@editora/paste-cleaner": patch
---

A plugin's `destroy` hook now runs, once for every `init`.

- `destroy` runs when an editor is removed, before `<editora-editor>` is built again (`setConfig()`, or a move in the page), when the React editor unmounts, and when a plugin leaves its list. It used to be never called.
- `destroy` gets `{ editorElement }`, the editor that is going away. The same plugin object can serve several editors, so undo only what was done for that one. The object can be started again afterwards.
- `<editora-editor>` runs `init` once per build, with `{ editorElement }`. It used to run a second time without it.
- The React editor runs `init` when the editor is on the page instead of while rendering. A plugin object that stays in the list is no longer started again when other props change.
- The built-in plugins clean up only the editor that goes away. The others on the page keep their open panels, menus, tracking, approval lock and live connection.
- With two editors on a page, slash commands work only in the editors that have the plugin, each with its own commands.
- AI review, agent, authorship and paste cleaner listen from `init` on instead of from the moment they are created. A page that uses these plugins without an Editora editor has to call `init()` itself.
