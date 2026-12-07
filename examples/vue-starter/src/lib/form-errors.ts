import { nextTick } from "vue";
import type { FieldErrors } from "../api/store";

/** Empties a reactive errors object before the next save. */
export function clearErrors(errors: FieldErrors): void {
  for (const key of Object.keys(errors) as (keyof FieldErrors)[]) delete errors[key];
}

/**
 * Waits for the errors to render, then moves focus to the first field with one (an Editora field shows it with
 * validation="error", the editor with aria-invalid), so a keyboard or screen-reader user lands on what to fix.
 */
export async function focusFirstError(form: HTMLFormElement): Promise<void> {
  await nextTick();
  form.querySelector<HTMLElement>('[validation="error"], [aria-invalid="true"]')?.focus();
}
