import { attachAnchoredPopover, type AnchoredPopoverHandle } from '../src/utils/anchoredPopover';
import { applyColorToSelection } from '../src/utils/colorSelectionApply';
import { returnFocusToText } from './dialogHelpers';
import { createStyleElement } from './injectedStyles';
import { notify } from './notify';
import { mountOverlay } from './overlayHost';
import { activeSelection } from './shadowSelection';
import { ensureUiKit, themeUi, UI_ICONS } from './uiKit';

/** The popover under the text colour and highlight buttons: a palette, the colours used last, any other colour. */
export interface ColorPickerOptions {
  /** The command of the toolbar button the picker opens under. */
  command: string;
  property: 'color' | 'background-color';
  title: string;
  /** The choice that takes the colour off again. */
  resetLabel: string;
  /** Shown when there is no text to colour. */
  nothingSelected: string;
  /** Class the picker carries, for tests and page styles. */
  className: string;
  /** A column per hue, from `HUES`, and a row per tone. */
  tones: Array<{ name: string; colors: string[] }>;
}

export const HUES = ['grey', 'red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink'];
const EDITOR = '[data-editora-editor="true"], .rte-editor, .editora-editor';
const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;
const RECENT_MAX = 8;

const STYLE_ID = 'rte-color-picker-styles';
const CSS = `
  .rte-color-picker {
    box-sizing: border-box; width: 252px; padding: 12px; border: 1px solid var(--rte-ui-line); border-radius: 12px;
    background: var(--rte-ui-bg); color: var(--rte-ui-text);
    box-shadow: 0 12px 32px rgba(15, 23, 42, 0.16), 0 2px 6px rgba(15, 23, 42, 0.08);
    font: 13px/1.4 var(--rte-font-family-base, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif);
  }
  .rte-color-picker[data-rte-ui="dark"] { box-shadow: 0 14px 36px rgba(0, 0, 0, 0.55); }
  .rte-color-picker * { box-sizing: border-box; }
  .rte-color-picker-head { display: flex; align-items: center; justify-content: space-between; margin: -4px -4px 6px 0; }
  .rte-color-picker-title { font-weight: 600; }
  .rte-color-picker-reset {
    display: flex; align-items: center; gap: 8px; width: 100%; min-height: 32px; margin: 0 0 10px; padding: 4px 8px;
    border: 1px solid var(--rte-ui-line-strong); border-radius: 7px; background: transparent; color: var(--rte-ui-text);
    font: inherit; font-weight: 500; text-align: left; cursor: pointer;
  }
  .rte-color-picker-reset:hover { background: var(--rte-ui-hover); }
  .rte-color-picker-reset::before {
    content: ''; flex: none; width: 16px; height: 16px; border: 1px solid var(--rte-ui-control-line, #8b95a5); border-radius: 50%;
    background: linear-gradient(to bottom right, transparent calc(50% - 1px), #dc2626 calc(50% - 1px) calc(50% + 1px), transparent calc(50% + 1px)), #ffffff;
  }
  .rte-color-picker-reset[aria-pressed="true"] { border-color: var(--rte-ui-accent-line); background: var(--rte-ui-hover); }
  .rte-color-grid { display: grid; grid-template-columns: repeat(8, 24px); justify-content: space-between; row-gap: 5px; }
  .rte-color-swatch {
    position: relative; width: 24px; height: 24px; margin: 0; padding: 0; border: 0; border-radius: 6px; cursor: pointer;
    box-shadow: inset 0 0 0 1px rgba(15, 23, 42, 0.18); transition: transform 0.1s ease;
  }
  [data-rte-ui="dark"] .rte-color-swatch { box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.24); }
  .rte-color-swatch:hover { transform: scale(1.12); }
  .rte-color-swatch[aria-pressed="true"]::after {
    content: ''; position: absolute; inset: 6px; border-radius: 50%; background: #ffffff; box-shadow: 0 0 0 1.5px #0f172a;
  }
  .rte-color-picker :is(.rte-color-swatch, .rte-color-picker-reset, .rte-color-custom-well):is(:focus-visible, :focus-within) {
    outline: 2px solid var(--rte-ui-accent-line); outline-offset: 2px;
  }
  .rte-color-picker-label { margin: 12px 0 6px; color: var(--rte-ui-muted); font-size: 12px; font-weight: 500; }
  .rte-color-custom { display: flex; align-items: center; gap: 8px; }
  .rte-color-custom-well { position: relative; flex: none; width: 34px; height: 34px; border: 1px solid var(--rte-ui-control-line, #8b95a5); border-radius: 7px; overflow: hidden; }
  .rte-color-custom-well input { position: absolute; inset: -6px; width: calc(100% + 12px); height: calc(100% + 12px); margin: 0; padding: 0; border: 0; cursor: pointer; }
  .rte-color-custom .rte-ui-input { flex: 1; font-variant-numeric: tabular-nums; text-transform: uppercase; }
  @media (prefers-reduced-motion: reduce) { .rte-color-swatch { transition: none; } .rte-color-swatch:hover { transform: none; } }
`;

/** What was chosen last, per kind of colour: the usual need is the same colour again somewhere else. */
const recent: Record<ColorPickerOptions['property'], string[]> = { color: [], 'background-color': [] };

let open: { element: HTMLElement; popover: AnchoredPopoverHandle; options: ColorPickerOptions; range: Range | null; editor: HTMLElement | null } | null = null;

const elementOf = (node: Node | null): HTMLElement | null => (node instanceof HTMLElement ? node : (node?.parentElement ?? null));

/** `#abc`, `abc`, `#aabbcc` and `aabbcc` as `#aabbcc`; null for anything else. */
export function parseHex(text: string): string | null {
  const digits = HEX.exec(text.trim())?.[1]?.toLowerCase();
  if (!digits) return null;
  return `#${digits.length === 3 ? digits.replace(/./g, '$&$&') : digits}`;
}

function rgbToHex(value: string): string | null {
  const match = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(value);
  if (!match || match[4] === '0') return null;
  return `#${[match[1], match[2], match[3]].map((part) => Number(part).toString(16).padStart(2, '0')).join('')}`;
}

/** The colour given to the text at the start of the selection, or null when it has none of its own. */
function currentColor(property: ColorPickerOptions['property'], range: Range | null, editor: HTMLElement | null): string | null {
  // A selection that starts at the very end of a text begins, to the reader, with the text after it.
  const start = range?.startContainer ?? null;
  const next = start instanceof Text && range!.startOffset === start.data.length && !range!.collapsed ? start.nextSibling : null;
  for (let element = elementOf(next ?? start); element && element !== editor; element = element.parentElement) {
    if (element.style.getPropertyValue(property)) return rgbToHex(getComputedStyle(element).getPropertyValue(property));
  }
  return null;
}

/** The button the command was run from, or the one in the active editor when it came from a shortcut. */
function findButton(command: string, editor: HTMLElement | null): HTMLElement | null {
  const shown = (button: HTMLElement | undefined): button is HTMLElement => {
    if (!button?.isConnected) return false;
    const { width, height } = button.getBoundingClientRect();
    const { visibility, pointerEvents } = getComputedStyle(button);
    return (width > 0 || height > 0) && visibility !== 'hidden' && pointerEvents !== 'none';
  };
  const last = window as unknown as { __editoraLastCommand?: string; __editoraLastCommandButton?: HTMLElement };
  if (last.__editoraLastCommand === command && shown(last.__editoraLastCommandButton)) return last.__editoraLastCommandButton;
  const buttons = (root: ParentNode | null): HTMLElement[] =>
    root ? Array.from(root.querySelectorAll<HTMLElement>(`[data-command="${command}"]`)) : [];
  return [...buttons(editor), ...buttons(document)].find(shown) ?? null;
}

export function closeColorPicker(): void {
  if (!open) return;
  const { element, popover, range, editor } = open;
  // The picker took the focus when it opened (or a colour was just chosen): hand it back to the text, selection and all.
  const hadFocus = element.contains(document.activeElement);
  open = null;
  popover.destroy();
  element.remove();
  if (hadFocus) returnFocusToText(editor, range);
}

function choose(color: string): void {
  if (!open) return;
  const { options, range } = open;
  if (color) recent[options.property] = [color, ...recent[options.property].filter((used) => used !== color)].slice(0, RECENT_MAX);
  applyColorToSelection({ color, styleProperty: options.property, savedRange: range });
  // The text has the focus and its selection again, so closing has nothing to hand back.
  closeColorPicker();
}

function swatches(colors: Array<{ color: string; label: string }>, current: string | null): string {
  return colors
    .map(
      ({ color, label }) =>
        `<button type="button" class="rte-color-swatch" style="background-color: ${color}" data-color="${color}" title="${label}" aria-label="${label}" aria-pressed="${color === current}" tabindex="-1"></button>`
    )
    .join('');
}

/** Arrow keys, Home and End move between the colours of a grid, which is one stop for Tab. */
function moveInGrid(event: KeyboardEvent): void {
  const cell = (event.target as Element).closest?.<HTMLElement>('.rte-color-swatch');
  const grid = cell?.parentElement;
  if (!cell || !grid) return;
  const cells = Array.from(grid.children) as HTMLElement[];
  const at = cells.indexOf(cell);
  const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: HUES.length, ArrowUp: -HUES.length }[event.key];
  const to = event.key === 'Home' ? 0 : event.key === 'End' ? cells.length - 1 : step === undefined ? -1 : at + step;
  if (step === undefined && to < 0) return;
  event.preventDefault();
  const target = cells[to];
  if (!target) return;
  cell.tabIndex = -1;
  target.tabIndex = 0;
  target.focus();
}

/** Opens the picker under its toolbar button, or closes it when it is open. */
export function toggleColorPicker(options: ColorPickerOptions): boolean {
  const reopened = open?.options.property === options.property;
  closeColorPicker();
  if (reopened) return true;

  const selection = activeSelection();
  const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0).cloneRange() : null;
  const editor = elementOf(range?.startContainer ?? null)?.closest<HTMLElement>(EDITOR) ?? document.activeElement?.closest<HTMLElement>(EDITOR) ?? null;
  const button = findButton(options.command, editor);
  if (!button) return false;
  if (!range?.toString()) {
    notify(options.nothingSelected);
    return false;
  }

  ensureUiKit();
  if (!document.getElementById(STYLE_ID)) {
    const style = createStyleElement();
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  const current = currentColor(options.property, range, editor);
  const palette = options.tones.flatMap(({ name, colors }) => colors.map((color, hue) => ({ color, label: `${name ? `${name} ${HUES[hue]}` : HUES[hue]} ${color.toUpperCase()}` })));
  const nameOf = (color: string) => palette.find((entry) => entry.color === color)?.label ?? color.toUpperCase();
  const used = recent[options.property];

  const element = document.createElement('div');
  element.className = `rte-color-picker ${options.className}`;
  element.innerHTML = `
    <div class="rte-color-picker-head">
      <span class="rte-color-picker-title">${options.title}</span>
      <button type="button" class="rte-ui-icon-button" data-close aria-label="Close">${UI_ICONS.close}</button>
    </div>
    <button type="button" class="rte-color-picker-reset" data-color="" aria-pressed="${current === null}">${options.resetLabel}</button>
    <div class="rte-color-grid" role="group" aria-label="Colors">${swatches(palette, current)}</div>
    ${used.length ? `<div class="rte-color-picker-label">Recent</div><div class="rte-color-grid" role="group" aria-label="Recent colors">${swatches(used.map((color) => ({ color, label: nameOf(color) })), current)}</div>` : ''}
    <div class="rte-color-picker-label">Custom</div>
    <form class="rte-color-custom" novalidate>
      <span class="rte-color-custom-well"><input type="color" aria-label="Pick any color" value="${current ?? palette[0].color}"></span>
      <input type="text" class="rte-ui-input" aria-label="Hex color" placeholder="#1D4ED8" maxlength="7" spellcheck="false" autocomplete="off" value="${current ?? ''}">
      <button type="submit" class="rte-ui-button">Apply</button>
    </form>`;
  themeUi(element, button);
  element.querySelectorAll('.rte-color-grid').forEach((grid) => {
    (grid.querySelector<HTMLElement>('[aria-pressed="true"]') ?? (grid.firstElementChild as HTMLElement)).tabIndex = 0;
  });

  const [well, hex] = Array.from(element.querySelectorAll('input'));
  element.addEventListener('keydown', moveInGrid);
  element.addEventListener('click', (event) => {
    event.stopPropagation();
    const target = event.target as Element;
    const choice = target.closest<HTMLElement>('[data-color]');
    if (choice) choose(choice.dataset.color!);
    else if (target.closest('[data-close]')) closeColorPicker();
  });
  well.addEventListener('input', () => {
    hex.value = well.value;
    hex.removeAttribute('aria-invalid');
  });
  hex.addEventListener('input', () => {
    hex.removeAttribute('aria-invalid');
    const color = parseHex(hex.value);
    if (color) well.value = color;
  });
  element.querySelector('form')!.addEventListener('submit', (event) => {
    event.preventDefault();
    const color = parseHex(hex.value);
    if (color) return choose(color);
    hex.setAttribute('aria-invalid', 'true');
    hex.focus();
  });

  mountOverlay(element, button);
  const popover = attachAnchoredPopover({
    popover: element,
    anchor: button,
    onClose: closeColorPicker,
    gap: 6,
    margin: 8,
    zIndex: 10000,
    label: options.title,
    initialFocus: '.rte-color-swatch[aria-pressed="true"], .rte-color-swatch'
  });
  open = { element, popover, options, range, editor };
  return true;
}
