// The theme, written as CSS by the server, so pages have their colours before any JavaScript runs.
// Editora's components read the --ui-* variables; createThemeTokens and themeToCss come from
// @editora/ui-core/runtime, which runs in Node as well as the browser.
import { createThemeTokens, themeToCss } from "@editora/ui-core/runtime";

const FONT =
  'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

// Change the brand here: accentPalette is one of "blue", "green", "amber", "red" or "gray".
const BRAND = { accentPalette: "blue" };
const SHARED = {
  radius: "10px",
  typography: { family: FONT, headingFamily: FONT },
};

const tokens = (mode) => createThemeTokens(SHARED, { ...BRAND, mode });

/**
 * Light by default, dark when the system asks for it, and either one when the visitor picks it
 * (the toggle stores the choice in a cookie and the server writes it on <html data-theme>).
 */
export function themeStylesheet() {
  return [
    themeToCss(tokens("light"), ":root"),
    ":root { color-scheme: light; }",
    "@media (prefers-color-scheme: dark) {",
    themeToCss(tokens("dark"), ':root:not([data-theme="light"])'),
    '  :root:not([data-theme="light"]) { color-scheme: dark; }',
    "}",
    themeToCss(tokens("dark"), ':root[data-theme="dark"]'),
    ':root[data-theme="dark"] { color-scheme: dark; }',
  ].join("\n");
}
