import { afterEach, describe, expect, it } from 'vitest';
import { ToolbarRenderer } from '../ToolbarRenderer';

// The version diff README lists its button as `versionDiff`, which is the item's id. Only commands were looked up,
// so the web component left the button out without a word.

const PLUGIN = {
  name: 'versionDiff',
  toolbar: [
    { id: 'versionDiff', label: 'Version Diff', command: 'openVersionDiff', icon: 'V' },
    // Another item's command wins over an id of the same name.
    { id: 'openVersionDiff', label: 'Other', command: 'other', icon: 'O' },
  ],
} as any;

let host: HTMLElement;
let renderer: ToolbarRenderer;

afterEach(() => {
  renderer.destroy?.();
  host.remove();
});

const commandsFor = (items: string) => {
  host = document.createElement('div');
  document.body.appendChild(host);
  renderer = new ToolbarRenderer({ items }, [PLUGIN]);
  renderer.render(host);
  return Array.from(host.querySelectorAll('[data-command]')).map((button) => button.getAttribute('data-command'));
};

describe('toolbar item names', () => {
  it('finds an item by its id', () => {
    expect(commandsFor('versionDiff')).toEqual(['openVersionDiff']);
  });

  it('still finds it by its command, once', () => {
    expect(commandsFor('openVersionDiff')).toEqual(['openVersionDiff']);
  });
});
