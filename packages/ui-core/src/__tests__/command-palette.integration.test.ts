import { beforeEach, describe, expect, it } from 'vitest';
import '../components/ui-command-palette';

function flushMicrotask() {
  return Promise.resolve();
}

describe('ui-command-palette integration', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('uses ui-listbox for active command movement and selection', async () => {
    const el = document.createElement('ui-command-palette') as HTMLElement;
    el.innerHTML = `
      <button slot="command">Open file</button>
      <button slot="command">Rename symbol</button>
      <button slot="command">Format document</button>
    `;

    let selectedIndex: number | null = null;
    el.addEventListener('select', (event: Event) => {
      selectedIndex = (event as CustomEvent<{ index: number }>).detail.index;
    });

    document.body.appendChild(el);
    await flushMicrotask();

    el.setAttribute('open', '');
    await flushMicrotask();

    const command = el.shadowRoot?.querySelector('ui-command') as HTMLElement | null;
    expect(command).toBeTruthy();
    expect(command?.shadowRoot?.querySelector('ui-listbox.list')).toBeTruthy();

    const input = command?.shadowRoot?.querySelector('.search') as HTMLInputElement | null;
    expect(input).toBeTruthy();

    input?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await flushMicrotask();

    input?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await flushMicrotask();

    expect(selectedIndex).toBe(1);
    expect(el.hasAttribute('open')).toBe(false);
  });

  it('names its dialog from the label attribute', async () => {
    const el = document.createElement('ui-command-palette') as HTMLElement;
    el.innerHTML = `<button slot="command">Open file</button>`;
    document.body.appendChild(el);
    await flushMicrotask();

    const panel = () => el.shadowRoot?.querySelector('.panel') as HTMLElement | null;
    expect(panel()?.getAttribute('aria-label')).toBe('Command palette');

    el.setAttribute('label', 'Search "docs" & <pages>');
    expect(panel()?.getAttribute('aria-label')).toBe('Search "docs" & <pages>');

    el.removeAttribute('label');
    expect(panel()?.getAttribute('aria-label')).toBe('Command palette');
  });

  it('renders a label set before it connects, quotes included', async () => {
    const el = document.createElement('ui-command-palette') as HTMLElement;
    el.setAttribute('label', 'Search "docs"');
    document.body.appendChild(el);
    await flushMicrotask();

    const panel = el.shadowRoot?.querySelector('.panel') as HTMLElement | null;
    expect(panel?.getAttribute('aria-label')).toBe('Search "docs"');
    expect(panel?.getAttribute('role')).toBe('dialog');
  });

  describe('focus on close', () => {
    async function setup() {
      const trigger = document.createElement('button');
      trigger.textContent = 'Open';
      const other = document.createElement('input');
      const el = document.createElement('ui-command-palette') as HTMLElement & { closePalette(): void };
      el.innerHTML = `<button slot="command" data-value="a">Alpha</button><button slot="command" data-value="b">Beta</button>`;
      document.body.append(trigger, other, el);
      await flushMicrotask();
      trigger.focus();
      el.setAttribute('open', '');
      await new Promise((resolve) => setTimeout(resolve, 0));
      const input = el.shadowRoot!.querySelector('ui-command')!.shadowRoot!.querySelector('.search') as HTMLInputElement;
      return { trigger, other, el, input };
    }

    it('returns focus to the opener after Escape', async () => {
      const { trigger, el } = await setup();
      expect(document.activeElement).toBe(el);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(el.hasAttribute('open')).toBe(false);
      expect(document.activeElement).toBe(trigger);
    });

    it('returns focus after a selection and after an overlay click', async () => {
      const first = await setup();
      first.input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      expect(first.el.hasAttribute('open')).toBe(false);
      expect(document.activeElement).toBe(first.trigger);

      document.body.innerHTML = '';
      const second = await setup();
      (second.el.shadowRoot!.querySelector('.overlay') as HTMLElement).click();
      expect(second.el.hasAttribute('open')).toBe(false);
      expect(document.activeElement).toBe(second.trigger);
    });

    it('leaves focus alone when the page moved it before closing', async () => {
      const { other, el } = await setup();
      other.focus();
      el.closePalette();
      expect(document.activeElement).toBe(other);
    });

    it('does nothing when the opener is gone', async () => {
      const { trigger, el } = await setup();
      trigger.remove();
      expect(() => el.closePalette()).not.toThrow();
      expect(el.hasAttribute('open')).toBe(false);
    });
  });

  it('keeps quotes and tags in placeholder and empty text as text', async () => {
    const el = document.createElement('ui-command-palette') as HTMLElement;
    el.setAttribute('placeholder', 'Search "docs" <b>now</b>');
    el.setAttribute('empty-text', 'No match for <img src=x onerror="window.__pwned=1">');
    el.innerHTML = `<button slot="command">Open file</button>`;
    document.body.appendChild(el);
    await flushMicrotask();

    const command = el.shadowRoot!.querySelector('ui-command') as HTMLElement;
    expect(command.getAttribute('placeholder')).toBe('Search "docs" <b>now</b>');
    expect(command.getAttribute('empty-text')).toBe('No match for <img src=x onerror="window.__pwned=1">');

    const input = command.shadowRoot!.querySelector('.search') as HTMLInputElement;
    const empty = command.shadowRoot!.querySelector('.empty') as HTMLElement;
    expect(input.placeholder).toBe('Search "docs" <b>now</b>');
    expect(empty.textContent).toBe('No match for <img src=x onerror="window.__pwned=1">');
    expect(command.shadowRoot!.querySelector('img, b')).toBeNull();
  });
});

