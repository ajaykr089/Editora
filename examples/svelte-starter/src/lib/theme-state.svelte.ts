import { isDark, onThemeChange } from "./theme.ts";

/**
 * Whether the page is dark now, kept up to date as the toggle or the system changes it. Call it while a
 * component starts; read `.current`.
 */
export function darkTheme() {
  let dark = $state(isDark());
  $effect(() => onThemeChange(() => (dark = isDark())));
  return {
    get current() {
      return dark;
    },
  };
}
