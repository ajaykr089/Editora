---
'@editora/plugins': patch
---

The typings were missing things the package has: `CollaborationPlugin` and its options, the `role` option of
`TrackChangesPlugin`, the `fonts` option of `MathPlugin` and `preserveCase` in find and replace. TypeScript refused code
that works. A test now compares the typings with the source.
