import { afterNextRender, inject, Injector } from "@angular/core";

/** The first field a failed save marked: an Editora field shows it with validation="error", the editor with aria-invalid. */
export function focusFirstError(form: HTMLFormElement): void {
  form.querySelector<HTMLElement>('[validation="error"], [aria-invalid="true"]')?.focus();
}

/**
 * Call in a field initialiser. The function it returns waits for the errors to render, then moves focus to the first
 * field with one, so a keyboard or screen-reader user lands on what to fix instead of on the page.
 */
export function injectFocusFirstError(): (form: HTMLFormElement) => void {
  const injector = inject(Injector);
  // A frame later, because an Editora field finishes updating after Angular's render (ui-core 0.10.2 rebuilds
  // ui-input when its error appears, which would drop focus taken any sooner).
  return (form) => afterNextRender(() => requestAnimationFrame(() => focusFirstError(form)), { injector });
}
