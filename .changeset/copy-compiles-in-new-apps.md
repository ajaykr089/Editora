---
"@editora/cli": patch
"@editora/ui-core": patch
"@editora/ui-react": patch
---

`editora add <name> --copy`: the copied sources compile in an app made from Vite's React TypeScript template (React 19 types, `noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax`, `erasableSyntaxOnly`). Copying every component used to give 137 type errors in such an app. Dialog and AlertDialog can now be copied too: they imported their types from the `@editora/ui-core` root, so the CLI refused them.

ui-react's typings use `React.JSX.IntrinsicElements` for the `as` prop instead of the global `JSX` namespace, which React 19's types no longer have. Nothing changes at runtime.
