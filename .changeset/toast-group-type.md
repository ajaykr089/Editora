---
'@editora/toast': patch
'@editora/ui-react': patch
---

Export the `ToastGroup` type. Without it the typings of `@editora/ui-react` pointed at a file `@editora/toast` does not
have, which failed a TypeScript build with `skipLibCheck` off.
