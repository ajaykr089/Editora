import { tick } from "svelte";

/**
 * Waits for the errors to render, then moves focus to the first field with one (an Editora field shows it with
 * validation="error", the editor with aria-invalid), so a keyboard or screen-reader user lands on what to fix.
 */
export async function focusFirstError(form: HTMLFormElement): Promise<void> {
  await tick();
  form.querySelector<HTMLElement>('[validation="error"], [aria-invalid="true"]')?.focus();
}
