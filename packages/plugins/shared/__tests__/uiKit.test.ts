import { afterEach, describe, expect, it, vi } from 'vitest';
import { dockPanel, undockPanel } from '../panelDock';
import { accentColors, followTheme, issueSummary, themeUi } from '../uiKit';

const luminance = (color: string) => {
  const [r, g, b] = color.match(/\d+/g)!.map((part) => {
    const c = Number(part) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
};

const editorOf = (attributes = '') => {
  const root = document.createElement('div');
  root.innerHTML = `<div data-editora-editor="true" ${attributes}><div class="rte-content" contenteditable="true"><p>Text</p></div></div>`;
  document.body.append(root);
  return root.querySelector<HTMLElement>('.rte-content')!;
};

afterEach(() => {
  document.body.innerHTML = '';
});

describe('the accent', () => {
  it.each([
    ['#2563eb', '#ffffff', false],
    ['#1f75fe', '#ffffff', false],
    ['#60a5fa', '#1f2937', true],
    ['#facc15', '#ffffff', false],
    ['#000000', '#1f2937', true],
    ['not a colour', '', false],
  ])('can be read, and stands out, when it is %s on %s', (accent, surface, dark) => {
    const colors = accentColors(accent, surface, dark);
    expect(contrast(colors['on-accent'], colors.accent)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colors['on-accent'], colors['accent-hover'])).toBeGreaterThanOrEqual(4.5);
    const back = surface.startsWith('#1f') ? 'rgb(31, 41, 55)' : 'rgb(255, 255, 255)';
    expect(contrast(colors['accent-line'], back)).toBeGreaterThanOrEqual(3);
  });
});

describe('the theme', () => {
  it('is copied onto an element outside the editor', () => {
    const text = editorOf('data-theme="dark"');
    text.style.setProperty('--rte-color-primary', '#7c3aed'); // jsdom does not inherit custom properties
    const dialog = document.body.appendChild(document.createElement('div'));
    themeUi(dialog, text);
    expect(dialog.getAttribute('data-rte-ui')).toBe('dark');
    expect(dialog.style.getPropertyValue('--rte-ui-accent')).toBe('rgb(124, 58, 237)');
  });

  it('is followed while the panel is open', async () => {
    const text = editorOf();
    const panel = document.body.appendChild(document.createElement('div'));
    const stop = followTheme(panel, text);
    expect(panel.getAttribute('data-rte-ui')).toBe('light');
    text.parentElement!.classList.add('dark');
    await vi.waitFor(() => expect(panel.getAttribute('data-rte-ui')).toBe('dark'));
    stop();
  });
});

it('sums up issues in words', () => {
  expect(issueSummary([])).toBe('No issues');
  expect(issueSummary(['error'])).toBe('1 issue: 1 error');
  expect(issueSummary(['warning', 'info', 'info'], true)).toBe('3+ issues: 1 warning, 2 suggestions');
});

describe('a docked plugin panel', () => {
  const open = (text: HTMLElement, onHidden = vi.fn()) => {
    const panel = document.createElement('div');
    panel.className = 'my-panel';
    panel.innerHTML = '<input value="kept">';
    dockPanel({ editor: text, panel, title: 'My panel', onHidden });
    return { panel, onHidden };
  };

  it('keeps its contents when it is closed, and says so once', () => {
    const { panel, onHidden } = open(editorOf());
    expect(panel.classList.contains('show')).toBe(true);
    undockPanel(panel);
    undockPanel(panel);
    expect(onHidden).toHaveBeenCalledTimes(1);
    expect(panel.isConnected).toBe(false);
    expect(panel.querySelector('input')!.value).toBe('kept');
  });

  it('gives way to another panel of the same editor, not of another one', () => {
    const [one, two] = [editorOf(), editorOf()];
    const first = open(one);
    open(two);
    expect(first.onHidden).not.toHaveBeenCalled();
    open(one);
    expect(first.onHidden).toHaveBeenCalledTimes(1);
    expect(document.querySelectorAll('.rte-docked-panel')).toHaveLength(2);
  });
});
