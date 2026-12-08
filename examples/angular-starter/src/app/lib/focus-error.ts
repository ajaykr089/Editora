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
  return (form) => afterNextRender(() => focusFirstError(form), { injector });
}
