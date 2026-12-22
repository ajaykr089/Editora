import { accessibleText, all, tagOf, textOf } from '../dom.js';
import type { Rule } from '../types.js';

/** Inputs the browser names itself. */
const SELF_NAMED = new Set(['submit', 'reset']);

function labelText(control: Element): string {
  const wrapping = control.closest('label');
  if (wrapping && textOf(wrapping)) return textOf(wrapping);
  const id = control.getAttribute('id');
  if (!id) return '';
  // Compared by value, not through a selector: an id may hold characters a selector would have to escape.
  const label = Array.from(control.ownerDocument.querySelectorAll('label[for]')).find((item) => item.getAttribute('for') === id);
  return label ? textOf(label) : '';
}

function hasName(control: Element): boolean {
  if (tagOf(control) === 'input') {
    const type = (control.getAttribute('type') ?? 'text').toLowerCase();
    if (type === 'hidden' || SELF_NAMED.has(type)) return true;
    if (type === 'button' && control.getAttribute('value')?.trim()) return true;
    if (type === 'image' && control.getAttribute('alt')?.trim()) return true;
  }
  // The options of a select and the text in a textarea are values, not names.
  const isField = ['input', 'select', 'textarea'].includes(tagOf(control));
  const own = isField ? accessibleText(control.cloneNode(false) as Element) || labelledBy(control) : accessibleText(control);
  return Boolean(own || labelText(control));
}

function labelledBy(control: Element): string {
  return (control.getAttribute('aria-labelledby') ?? '')
    .split(/\s+/)
    .map((id) => (id ? control.ownerDocument.getElementById(id)?.textContent ?? '' : ''))
    .join('')
    .trim();
}

export const controlName: Rule = {
  id: 'control-name',
  title: 'Buttons and form fields need a name',
  severity: 'error',
  level: 'A',
  wcag: '4.1.2',
  check({ root, report }) {
    for (const control of all(root, 'button, [role="button"]:not(a[href]), input, select, textarea')) {
      if (control.getAttribute('aria-hidden') === 'true' || hasName(control)) continue;
      const isButton = tagOf(control) === 'button' || control.getAttribute('role') === 'button';
      report(control, {
        message: isButton ? 'This button has no name.' : 'This form field has no label.',
        help: isButton
          ? 'Screen readers announce it as just "button". Give it text that says what it does.'
          : 'Screen reader users cannot tell what to enter. A placeholder is not a label: it disappears as soon as someone types.',
        fixes: [
          {
            label: 'Add the name',
            kind: 'suggested',
            input: { label: isButton ? 'What does this button do?' : 'What goes in this field?' },
            apply(value) {
              if (value?.trim()) control.setAttribute('aria-label', value.trim());
            },
          },
        ],
      });
    }
  },
};

export const controlRules = [controlName];
