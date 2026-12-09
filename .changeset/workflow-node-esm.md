---
"@editora/workflow": minor
---

Every entry now imports in plain Node, on Node 16 and later: the build files end in `.mjs` (ES modules) and `.cjs`
(CommonJS) instead of `.esm.js` and `.cjs.js`. Before, `import '@editora/workflow'` failed on Node before 22.7 with
"Cannot use import statement outside a module", because the package has no `"type"` and Node read `.js` as CommonJS.
Imports through the package name (`@editora/workflow`, `/react`, `/runner`) are unchanged; only a path straight into
`dist/` changes.
