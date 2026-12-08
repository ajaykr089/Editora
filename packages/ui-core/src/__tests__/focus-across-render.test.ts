import { afterEach, describe, expect, it } from 'vitest';
import '../components/ui-combobox';
import '../components/ui-dialog';
import '../components/ui-button';
import '../components/ui-page-header';
import '../components/ui-pagination';
import '../components/ui-badge';
import '../components/ui-calendar';

// Changing an attribute re-renders most components, which replaced the focused input or button: focus fell
// back to the page while someone was typing or using a button, and in a dialog it left the modal. After a
// re-render, focus now goes to the same control in the new markup, with the caret where it was.

const frame = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));

function deepActive(): Element | null {
  let active: Element | null = document.activeElement;
  while (active && (active as HTMLElement).shadowRoot?.activeElement) active = (active as HTMLElement).shadowRoot!.activeElement;
  return active;
}

async function mount(html: string): Promise<HTMLElement> {
  document.body.innerHTML = html;
  await frame();
  await frame();
  return document.body.firstElementChild as HTMLElement;
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('focus across a re-render', () => {
  it('keeps a combobox focused, with its caret, when an error appears while typing', async () => {
    const box = await mount('<ui-combobox label="Country"><option value="fr">France</option><option value="de">Germany</option></ui-combobox>');
    const input = box.shadowRoot!.querySelector('input')!;
    input.focus();
    input.value = 'Fra';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.setSelectionRange(2, 2);

    box.setAttribute('validation', 'error');
    box.setAttribute('aria-describedby', 'country-error');
    await frame();

    const active = deepActive() as HTMLInputElement;
    expect(active?.localName).toBe('input');
    expect(box.shadowRoot!.contains(active)).toBe(true);
    expect(active.value).toBe('Fra');
    expect(active.selectionStart).toBe(2);
    expect(active.getAttribute('aria-invalid')).toBe('true');
  });

  it('keeps focus inside a dialog when its error message and button text change', async () => {
    const dialog = await mount('<ui-dialog open title="Rename" submit-text="Save"><p>Body</p></ui-dialog>');
    const button = Array.from(dialog.shadowRoot!.querySelectorAll('button')).find((b) => b.textContent?.includes('Save'));
    expect(button, 'the dialog renders a Save button').toBeTruthy();
    button!.focus();

    dialog.setAttribute('error-message', 'That name is taken.');
    dialog.setAttribute('submit-text', 'Try again');
    await frame();

    const active = deepActive();
    expect(dialog.shadowRoot!.contains(active)).toBe(true);
    expect(active?.textContent).toContain('Try again');
  });

  it('keeps a toggle button focused when its label changes', async () => {
    const button = await mount('<ui-button aria-label="Mute">M</ui-button>');
    button.shadowRoot!.querySelector('button')!.focus();
    button.setAttribute('aria-label', 'Unmute');
    await frame();
    const active = deepActive();
    expect(active?.localName).toBe('button');
    expect(button.shadowRoot!.contains(active)).toBe(true);
  });

  it('follows focus into a component inside the one that re-rendered', async () => {
    const pager = await mount('<ui-pagination count="10" page="2"></ui-pagination>');
    const first = pager.shadowRoot!.querySelector<HTMLElement>('button, a[href], [tabindex="0"]');
    expect(first, 'the pager renders a control').toBeTruthy();
    first!.focus();
    const signature = first!.outerHTML.slice(0, 40);

    pager.setAttribute('count', '12');
    await frame();
    const active = deepActive();
    expect(active && active !== document.body).toBe(true);
    expect(pager.shadowRoot!.contains(active)).toBe(true);
    expect(active!.outerHTML.slice(0, 40)).toBe(signature);
  });

  it('does not take focus from another field the user moved to', async () => {
    document.body.innerHTML = '<ui-combobox label="Country"><option value="fr">France</option></ui-combobox><input id="other" />';
    await frame();
    await frame();
    const box = document.querySelector('ui-combobox') as HTMLElement;
    box.shadowRoot!.querySelector('input')!.focus();
    const other = document.getElementById('other') as HTMLInputElement;

    box.setAttribute('placeholder', 'Pick a country');
    other.focus();
    await frame();

    expect(document.activeElement).toBe(other);
  });

  it('does not focus a component that did not have focus', async () => {
    document.body.innerHTML = '<input id="other" /><ui-combobox label="Country"><option value="fr">France</option></ui-combobox>';
    await frame();
    await frame();
    const other = document.getElementById('other') as HTMLInputElement;
    other.focus();
    (document.querySelector('ui-combobox') as HTMLElement).setAttribute('validation', 'error');
    await frame();
    expect(document.activeElement).toBe(other);
  });
});

describe('dialog re-render', () => {
  it('leaves focus on a field in the dialog body when the dialog re-renders', async () => {
    const dialog = await mount('<ui-dialog open title="Rename"><input id="name" /></ui-dialog>');
    const input = document.getElementById('name') as HTMLInputElement;
    input.focus();
    dialog.setAttribute('error-message', 'That name is taken.');
    await frame();
    expect(document.activeElement).toBe(input);
  });
});

describe('pagination re-render', () => {
  it('keeps focus on the page number that had it when the page count changes', async () => {
    const pager = await mount('<ui-pagination count="10" page="2"></ui-pagination>');
    const three = pager.shadowRoot!.querySelector<HTMLButtonElement>('[data-page="3"]:not([aria-label])')!;
    three.focus();
    pager.setAttribute('count', '12');
    await frame();
    expect(deepActive()?.getAttribute('data-page')).toBe('3');
    expect(deepActive()?.hasAttribute('aria-label')).toBe(false);
  });
});

describe('IME composition', () => {
  it('waits for a composition to end before re-rendering, then keeps focus', async () => {
    const box = await mount('<ui-combobox label="Country"><option value="jp">日本</option></ui-combobox>');
    const input = box.shadowRoot!.querySelector('input')!;
    input.focus();
    input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, composed: true }));

    box.setAttribute('label', 'Country (required)');
    await frame();
    // The input being composed into is still the same node.
    expect(box.shadowRoot!.querySelector('input')).toBe(input);
    expect(box.shadowRoot!.textContent).not.toContain('required');

    input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, composed: true, data: '日本' }));
    await frame();
    expect(box.shadowRoot!.textContent).toContain('required');
    expect(deepActive()?.localName).toBe('input');
  });
});

describe('range calendar', () => {
  it('picks the end date after the pointer moved to it (restored focus does not re-render under the pointer)', async () => {
    const calendar = await mount('<ui-calendar selection="range" year="2026" month="3"></ui-calendar>');
    const day = (d: string) => calendar.shadowRoot!.querySelector<HTMLButtonElement>(`.day[data-date="2026-03-${d}"]`)!;

    day('03').focus();
    day('03').click();
    await frame();
    // The pointer moves to the 9th: the calendar previews the range and re-renders.
    day('09').dispatchEvent(new PointerEvent('pointerover', { bubbles: true, composed: true }));
    await frame();
    // Pressing the 9th focuses it; the button must still be the one the click lands on.
    const pressed = day('09');
    pressed.focus();
    await frame();
    expect(pressed.isConnected).toBe(true);
    pressed.click();
    await frame();
    expect(calendar.getAttribute('value')).toMatch(/2026-03-03.*2026-03-09/);
  });
});
