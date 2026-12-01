---
"@editora/themes": patch
---

With only `themes/default.css` loaded, a dark palette set through the theme variables (`--ui-color-*`) left the toolbar icons black on the dark toolbar, and the heading/font dropdowns and the font-size input white. The default theme now draws toolbar icons in the button's text colour (`currentColor`, including shapes with a hard-coded black fill or stroke), and the dropdown menu, its hovered/focused items and the font-size input take their colours from `--ui-color-surface`, `--ui-color-surface-alt`, `--ui-color-text` and `--ui-color-border`, with the previous colours as fallbacks. `dark.css` and `acme.css` look the same as before; in the plain light theme the icons are now the toolbar text colour (`#334155`) instead of pure black.
