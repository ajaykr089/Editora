// The light and dark theme. Editora's components and src/styles.css read the --ui-* variables written here.
// Light by default, dark when the system asks for it, and either one when the visitor picks it with the
// toggle (kept in localStorage and written on <html data-theme>).
import { createThemeTokens, themeToCss } from "@editora/ui-core/runtime";

const FONT = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

// Change the brand here: accentPalette is one of "blue", "green", "amber", "red" or "gray".
const BRAND = { accentPalette: "blue" } as const;
const SHARED = { radius: "10px", typography: { family: FONT, headingFamily: FONT } };

const tokens = (mode: "light" | "dark") => createThemeTokens(SHARED, { ...BRAND, mode });

export type ThemeChoice = "light" | "dark";
const KEY = "editora-starter.theme";
const root = document.documentElement;
const systemDark = matchMedia("(prefers-color-scheme: dark)");

/** Writes the theme's CSS into the page and applies the stored choice. Call once, before the app renders. */
export function installTheme(): void {
  const style = document.createElement("style");
  style.id = "app-theme";
  style.textContent = [
    themeToCss(tokens("light"), ":root"),
    ":root { color-scheme: light; }",
    "@media (prefers-color-scheme: dark) {",
    themeToCss(tokens("dark"), ':root:not([data-theme="light"])'),
    '  :root:not([data-theme="light"]) { color-scheme: dark; }',
    "}",
    themeToCss(tokens("dark"), ':root[data-theme="dark"]'),
    ':root[data-theme="dark"] { color-scheme: dark; }',
  ].join("\n");
  document.head.prepend(style);
  const stored = localStorage.getItem(KEY);
  if (stored === "light" || stored === "dark") root.dataset["theme"] = stored;
}

export const isDark = () => root.dataset["theme"] === "dark" || (!root.dataset["theme"] && systemDark.matches);

export function setTheme(choice: ThemeChoice): void {
  root.dataset["theme"] = choice;
  localStorage.setItem(KEY, choice);
  window.dispatchEvent(new Event("app-theme-change"));
}

/** Calls back when the theme changes, from the toggle or the system. Returns a function that stops it. */
export function onThemeChange(callback: () => void): () => void {
  window.addEventListener("app-theme-change", callback);
  systemDark.addEventListener("change", callback);
  return () => {
    window.removeEventListener("app-theme-change", callback);
    systemDark.removeEventListener("change", callback);
  };
}
