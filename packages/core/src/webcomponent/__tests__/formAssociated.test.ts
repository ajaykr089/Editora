import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { RichTextEditorElement } from '../RichTextEditor';
import { PluginLoader } from '../../config/PluginLoader';

// <editora-editor> is a form control, like <textarea>: with a `name` its HTML goes with the form, reset puts back
// the starting content, a disabled fieldset disables it and `required` stops an empty submit. jsdom has no
// ElementInternals, so this records what the element reports to a stand-in; the browser check covers the rest.

type Recorded = { value: string | null; validity: ValidityStateFlags; message?: string };

function installInternalsStub(): Map<HTMLElement, Recorded> {
  const records = new Map<HTMLElement, Recorded>();
  (HTMLElement.prototype as any).attachInternals = function attachInternals(this: HTMLElement) {
    const record: Recorded = { value: null, validity: {} };
    records.set(this, record);
    return {
      form: null,
      setFormValue(value: string | null) {
        record.value = value;
      },
      setValidity(flags: ValidityStateFlags, message?: string) {
        record.validity = flags;
        record.message = message;
      },
      get validity() {
        return { valid: !Object.values(record.validity).some(Boolean), ...record.validity };
      },
      get validationMessage() {
        return record.message ?? '';
      },
      checkValidity() {
        return !Object.values(record.validity).some(Boolean);
      },
    };
  };
  return records;
}

const nextMutations = () => new Promise((r) => setTimeout(r, 0));

async function mount(html: string, attrs: Record<string, string> = {}) {
  const el = document.createElement('editora-editor') as any;
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.jsConfig = { plugins: [] };
  el.innerHTML = html;
  document.body.appendChild(el);
  for (let i = 0; i < 40 && !el.querySelector('.editora-content'); i++) {
    await new Promise((r) => setTimeout(r, 25));
  }
  const content = el.querySelector('.editora-content') as HTMLElement;
  expect(content, 'editor content element').toBeTruthy();
  return { el, content };
}

describe('<editora-editor> in a form', () => {
  let records: Map<HTMLElement, Recorded>;

  beforeAll(() => {
    records = installInternalsStub();
    (RichTextEditorElement as any).__globalPluginLoader = new PluginLoader();
    if (!customElements.get('editora-editor')) customElements.define('editora-editor', RichTextEditorElement);
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('is form-associated', () => {
    expect((RichTextEditorElement as any).formAssociated).toBe(true);
  });

  it('reports its starting HTML before the plugins have loaded', () => {
    const el = document.createElement('editora-editor') as any;
    el.jsConfig = { plugins: [] };
    el.innerHTML = '<p>Draft</p>';
    document.body.appendChild(el);
    expect(records.get(el)?.value).toBe('<p>Draft</p>');
    expect(el.value).toBe('<p>Draft</p>');
  });

  it('keeps the form value in step with every change to the content', async () => {
    const { el, content } = await mount('<p>One</p>', { name: 'body' });
    expect(records.get(el)?.value).toBe('<p>One</p>');

    content.innerHTML = '<p>One <strong>two</strong></p>';
    await nextMutations();
    expect(records.get(el)?.value).toBe('<p>One <strong>two</strong></p>');
    expect(el.value).toBe('<p>One <strong>two</strong></p>');
  });

  it('submits nothing for an empty paragraph', async () => {
    const { el, content } = await mount('<p>Text</p>');
    content.innerHTML = '<p><br></p>';
    await nextMutations();
    expect(records.get(el)?.value).toBe('');
    expect(el.value).toBe('');
  });

  it('counts an image or a table as content', async () => {
    const { el } = await mount('<p><img src="a.png" alt="A"></p>', { required: '' });
    expect(records.get(el)?.value).toContain('<img');
    expect(records.get(el)?.validity).toEqual({});
  });

  it('is invalid when required and empty, and valid once there is text', async () => {
    const { el, content } = await mount('', { required: '' });
    expect(records.get(el)?.validity).toEqual({ valueMissing: true });
    expect(records.get(el)?.message).toBeTruthy();
    expect(content.getAttribute('aria-required')).toBe('true');

    content.innerHTML = '<p>Hello</p>';
    await nextMutations();
    expect(records.get(el)?.validity).toEqual({});

    el.required = false;
    content.innerHTML = '';
    await nextMutations();
    expect(records.get(el)?.validity).toEqual({});
    expect(content.hasAttribute('aria-required')).toBe(false);
  });

  it('setContent() and the value setter update the form value at once', async () => {
    const { el } = await mount('<p>Old</p>');
    el.setContent('<p>New</p>');
    expect(records.get(el)?.value).toBe('<p>New</p>');
    el.value = '<h2>Title</h2>';
    expect(records.get(el)?.value).toBe('<h2>Title</h2>');
    expect(el.getContent()).toBe('<h2>Title</h2>');
  });

  it('setContent() before the editor is built is not lost', async () => {
    const el = document.createElement('editora-editor') as any;
    el.jsConfig = { plugins: [] };
    el.innerHTML = '<p>Markup</p>';
    document.body.appendChild(el);
    el.setContent('<p>From script</p>');
    for (let i = 0; i < 40 && !el.querySelector('.editora-content'); i++) {
      await new Promise((r) => setTimeout(r, 25));
    }
    expect(el.getContent()).toBe('<p>From script</p>');
    expect(records.get(el)?.value).toBe('<p>From script</p>');
  });

  it('sanitizes what it reports, also before it is built', () => {
    const el = document.createElement('editora-editor') as any;
    el.jsConfig = { plugins: [] };
    el.setAttribute('data-initial-content', '<p>Hi<img src=x onerror="alert(1)"></p>');
    document.body.appendChild(el);
    expect(records.get(el)?.value).not.toContain('onerror');
  });

  it('a form reset puts back the starting content and reports the change', async () => {
    const { el, content } = await mount('<p>Start</p>');
    content.innerHTML = '<p>Edited</p>';
    await nextMutations();
    const changes: string[] = [];
    el.addEventListener('content-change', (e: CustomEvent) => changes.push(e.detail.html));

    el.formResetCallback();
    expect(el.getContent()).toBe('<p>Start</p>');
    expect(records.get(el)?.value).toBe('<p>Start</p>');
    expect(changes).toEqual(['<p>Start</p>']);
  });

  it('a disabled fieldset disables the editor, and enabling it gives the editor back', async () => {
    const { el, content } = await mount('<p>Text</p>');
    el.formDisabledCallback(true);
    expect(content.contentEditable).toBe('false');
    expect(el.classList.contains('editora-disabled')).toBe(true);

    el.formDisabledCallback(false);
    expect(content.contentEditable).toBe('true');
    expect(el.classList.contains('editora-disabled')).toBe(false);
  });

  it('a required editor in a disabled fieldset is not invalid', async () => {
    const { el } = await mount('', { required: '' });
    el.formDisabledCallback(true);
    expect(records.get(el)?.validity).toEqual({});
  });

  it('restores what the browser saved for the page', async () => {
    const { el } = await mount('<p>Start</p>');
    el.formStateRestoreCallback('<p>Typed before going back</p>');
    expect(el.getContent()).toBe('<p>Typed before going back</p>');
  });

  it('exposes name and validity like a textarea', async () => {
    const { el } = await mount('', { name: 'body', required: '' });
    expect(el.name).toBe('body');
    expect(el.checkValidity()).toBe(false);
    expect(el.validity.valueMissing).toBe(true);
    expect(el.validationMessage).toBeTruthy();
  });
});
