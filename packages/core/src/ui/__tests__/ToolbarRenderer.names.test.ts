import { afterEach, describe, expect, it } from 'vitest';
import { ToolbarRenderer } from '../ToolbarRenderer';

// The heading menu showed "P" and was announced as "P": the text inside a button is its accessible name, ahead
// of its title. A toolbar item can now say what the control is called (`ariaLabel`), apart from what it shows.

const PLUGIN = {
  name: 'names',
  toolbar: [
    { label: 'P', ariaLabel: 'Text style', command: 'setBlockType', type: 'dropdown', options: [{ label: 'P', value: 'p' }] },
    { label: 'Align', command: 'setTextAlignment', type: 'inline-menu', icon: 'A', options: [{ label: 'Left', value: 'left' }] },
    { label: 'Bold', command: 'toggleBold', icon: 'B' },
    { label: 'Italic', command: 'toggleItalic', icon: '<svg width="10" height="10"></svg>' },
  ],
} as any;

let host: HTMLElement;
let renderer: ToolbarRenderer;

afterEach(() => {
  renderer.destroy?.();
  host.remove();
});

function render() {
  host = document.createElement('div');
  document.body.appendChild(host);
  renderer = new ToolbarRenderer({ items: 'setBlockType setTextAlignment toggleBold toggleItalic' }, [PLUGIN]);
  renderer.render(host);
}

describe('toolbar control names', () => {
  it('names a menu by ariaLabel while it shows its label', () => {
    render();
    const trigger = host.querySelector('.editora-toolbar-dropdown-trigger') as HTMLButtonElement;
    expect(trigger.textContent).toBe('P');
    expect(trigger.getAttribute('aria-label')).toBe('Text style');
    expect(trigger.title).toBe('Text style');
  });

  it('names text-icon buttons and inline menus by their label, not their icon text', () => {
    render();
    const inline = host.querySelector('.editora-toolbar-inline-menu > button') as HTMLButtonElement;
    expect(inline.getAttribute('aria-label')).toBe('Align');
    const bold = host.querySelector('[data-command="toggleBold"]') as HTMLButtonElement;
    expect(bold.getAttribute('aria-label')).toBe('Bold');
    const italic = host.querySelector('[data-command="toggleItalic"]') as HTMLButtonElement;
    expect(italic.getAttribute('aria-label')).toBe('Italic');
    expect(italic.title).toBe('Italic');
  });
});
