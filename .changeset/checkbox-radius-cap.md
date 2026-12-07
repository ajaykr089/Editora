---
"@editora/ui-core": patch
---

`ui-checkbox` stays a rounded square with a larger theme radius. Its corners were the theme's `--ui-radius` minus 2px, so a 10px radius gave the 16px box 8px corners: a circle, which reads as a radio button. The corners now stop at 5px; the default theme's 4px is unchanged.
