import { DestroyRef, inject, signal } from "@angular/core";
import { isDark, onThemeChange } from "./theme";

/** Whether the page is dark now, kept up to date as the toggle or the system changes it. Call in a constructor. */
export function injectIsDark() {
  const dark = signal(isDark());
  const stop = onThemeChange(() => dark.set(isDark()));
  inject(DestroyRef).onDestroy(stop);
  return dark.asReadonly();
}
