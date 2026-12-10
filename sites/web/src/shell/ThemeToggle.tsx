import * as React from "react";
import { MoonIcon, SunIcon } from "./icons";

const STORAGE_KEY = "editora-theme";

function systemIsDark() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-color-scheme: dark)").matches
  );
}

function resolvedIsDark() {
  const set = document.documentElement.getAttribute("data-theme");
  if (set === "dark") return true;
  if (set === "light") return false;
  return !!systemIsDark();
}

/**
 * Switches between light and dark. The site starts dark (data-theme="dark" on <html> in index.html);
 * once the visitor picks a theme it is stored and applied before first paint by the inline script there.
 */
export function ThemeToggle() {
  // Unknown until mounted: the server cannot know the visitor's theme.
  const [dark, setDark] = React.useState<boolean | null>(null);

  React.useEffect(() => {
    setDark(resolvedIsDark());
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => setDark(resolvedIsDark());
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  const toggle = () => {
    const next = !resolvedIsDark();
    const value = next ? "dark" : "light";
    const apply = () => {
      document.documentElement.setAttribute("data-theme", value);
      setDark(next);
    };
    // Cross-fade the switch where the browser supports it and motion is welcome.
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => unknown;
    };
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (doc.startViewTransition && !reduce) doc.startViewTransition(apply);
    else apply();
    try {
      localStorage.setItem(STORAGE_KEY, value);
    } catch {
      // Storage blocked: the choice lasts for this page only.
    }
  };

  return (
    <button
      type="button"
      className="icon-btn theme-toggle"
      onClick={toggle}
      aria-label="Dark theme"
      aria-pressed={dark === null ? undefined : dark}
      title={dark ? "Switch to light theme" : "Switch to dark theme"}
    >
      <SunIcon className="when-dark" />
      <MoonIcon className="when-light" />
    </button>
  );
}
