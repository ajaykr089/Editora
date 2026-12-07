import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import '../components/ui-input';
import '../components/ui-textarea';
import '../components/ui-checkbox';
import '../components/ui-switch';
import '../components/ui-select';

// A form that will not submit must be able to say which field is the problem, and form code (Angular,
// Vue, plain scripts) calls `field.checkValidity()` as on a native input. Editora's fields reported their
// validity to the form but had none of these members, so the call threw and nothing said which field failed.

type Flags = Partial<Record<keyof ValidityStateFlags, boolean>>;

let original: PropertyDescriptor | undefined;

beforeAll(() => {
  // jsdom has no ElementInternals: a small stand-in that keeps what the element reports.
  original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'attachInternals');
  Object.defineProperty(HTMLElement.prototype, 'attachInternals', {
    configurable: true,
    value(this: HTMLElement) {
      const host = this;
      let flags: Flags = {};
      let message = '';
      return {
        form: null,
        labels: [] as unknown as NodeListOf<HTMLLabelElement>,
        willValidate: true,
        setFormValue() {},
        setValidity(next: Flags, text = '') {
          // Read each flag by name: a native ValidityState keeps them as getters, which a spread would miss.
          const keys = ['valueMissing', 'typeMismatch', 'patternMismatch', 'tooLong', 'tooShort', 'rangeUnderflow', 'rangeOverflow', 'stepMismatch', 'badInput', 'customError'] as const;
          flags = Object.fromEntries(keys.map((key) => [key, Boolean(next[key])]));
          message = Object.values(flags).some(Boolean) ? text : '';
        },
        get validity() {
          return { ...flags, valid: !Object.values(flags).some(Boolean) } as ValidityState;
        },
        get validationMessage() {
          return message;
        },
        checkValidity() {
          const valid = !Object.values(flags).some(Boolean);
          if (!valid) host.dispatchEvent(new Event('invalid', { cancelable: true }));
          return valid;
        },
        reportValidity() {
          return this.checkValidity();
        },
      };
    },
  });
});

afterAll(() => {
  if (original) Object.defineProperty(HTMLElement.prototype, 'attachInternals', original);
  else delete (HTMLElement.prototype as Partial<HTMLElement>).attachInternals;
  document.body.innerHTML = '';
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

async function mount<T extends HTMLElement>(html: string): Promise<T> {
  const holder = document.createElement('div');
  holder.innerHTML = html;
  document.body.appendChild(holder);
  await flush();
  return holder.firstElementChild as T;
}

type Field = HTMLElement & {
  value: string;
  checked: boolean;
  checkValidity(): boolean;
  reportValidity(): boolean;
  validity: ValidityState | undefined;
  validationMessage: string;
  willValidate: boolean;
};

describe('form fields have the validation members of a native input', () => {
  it.each([
    ['ui-input', '<ui-input name="email" required></ui-input>'],
    ['ui-textarea', '<ui-textarea name="note" required></ui-textarea>'],
  ])('%s: a required empty field is invalid until it has a value', async (_tag, html) => {
    const field = await mount<Field>(html);
    let invalidEvents = 0;
    field.addEventListener('invalid', () => invalidEvents++);
    expect(field.checkValidity()).toBe(false);
    expect(invalidEvents).toBe(1);
    expect(field.validity?.valid).toBe(false);
    expect(field.validity?.valueMissing).toBe(true);
    expect(field.validationMessage).not.toBe('');
    expect(field.willValidate).toBe(true);

    // Set from script and read at once: the answer must not be a microtask behind.
    field.value = 'something';
    expect(field.checkValidity()).toBe(true);
    expect(field.validationMessage).toBe('');
  });

  it.each([
    ['ui-checkbox', '<ui-checkbox name="terms" required>Terms</ui-checkbox>'],
    ['ui-switch', '<ui-switch name="ok" required>OK</ui-switch>'],
  ])('%s: a required box is invalid until it is checked', async (_tag, html) => {
    const field = await mount<Field>(html);
    expect(field.checkValidity()).toBe(false);
    field.checked = true;
    expect(field.checkValidity()).toBe(true);
    expect(field.reportValidity()).toBe(true);
  });

  it('ui-select: a required select with no value is invalid', async () => {
    const field = await mount<Field>('<ui-select name="s" required><option value="">Pick</option><option value="a">A</option></ui-select>');
    expect(field.checkValidity()).toBe(false);
    field.value = 'a';
    expect(field.checkValidity()).toBe(true);
  });
});
