---
"@editora/ui-core": patch
---

Accent palettes no longer recolour warnings. `createThemeTokens({}, { accentPalette: 'blue' })` used to set `colors.warning` to the accent colour, so a blue theme showed blue warnings. Warning, success and danger now keep their own colours whatever the accent.
