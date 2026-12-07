/**
 * Moves focus to the first field with an error (an Editora field shows it with validation="error", the editor with
 * aria-invalid), so a keyboard or screen-reader user lands on what to fix. Call it after the errors render: set them
 * inside flushSync first.
 */
export function focusFirstError(form: HTMLFormElement): void {
  form.querySelector<HTMLElement>('[validation="error"], [aria-invalid="true"]')?.focus();
}
