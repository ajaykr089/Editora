---
'@editora/plugin-blockquote': patch
'@editora/plugin-bold': patch
'@editora/plugin-fullscreen': patch
'@editora/plugin-heading': patch
'@editora/plugin-history': patch
'@editora/plugin-italic': patch
'@editora/plugin-link': patch
'@editora/plugin-list': patch
'@editora/plugin-table': patch
'@editora/checklist': patch
---

TypeScript projects that install these packages compile again. Their typings pointed at source files that import code
which is not in the package, so `tsc` failed with "Cannot find module '../../shared/…'".
