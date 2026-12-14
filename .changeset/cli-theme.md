---
"@editora/cli": minor
---

`editora theme --brand <color>` makes an Editora UI theme from a brand colour: the 12-step accent scale (and its alpha
scale, contrast, surface and indicator colours) for light and dark, built in OKLCH with the brand as step 9 and the
other steps following ui-core's own palettes at the brand's hue. It checks the contrast the brand decides (text on the
brand colour, accent text on the page, the brand against the page for focus rings), picks white or a dark tint for text
on the brand, moves focus rings to the accent text colour when the brand is too light, and suggests a nearby brand
colour when no text colour reads on it. The tokens come from the project's own @editora/ui-core (createThemeTokens):
a module for ThemeProvider with @editora/ui-react, or a stylesheet (--format css) with light on :root and dark under
[data-theme="dark"]. --dry-run, --json, --check (exit 1 on contrast failures) and --out are supported.
