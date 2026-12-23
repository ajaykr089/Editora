import { initDialogOverlay, returnFocusToText } from '../../shared/dialogHelpers';
import { getCleanEditorHTML } from '../../shared/editorOutput';
import { createStyleElement } from '../../shared/injectedStyles';
import { mountOverlay } from '../../shared/overlayHost';
import { deepActiveElement, selectionRangeIn } from '../../shared/shadowSelection';
import { compareBlocks, type DiffItem, type DiffResult, type Part } from './diff';
import { readBlocks, type Block, type Token } from './model';
import type { VersionDiffLabels, VersionDiffOpenArgs, VersionDiffPluginOptions } from './VersionDiffPlugin.native';

const STYLE_ID = 'rte-version-diff-styles';
const DARK_THEME_SELECTOR = '[theme="dark"], [data-theme="dark"], .dark, .editora-theme-dark, .rte-theme-dark';

const LABELS: Required<VersionDiffLabels> = {
  title: 'Compare versions',
  baseline: 'Earlier version',
  current: 'Current',
  noChanges: 'No differences between the two versions.',
  loading: 'Comparing\u2026',
  tabInline: 'In one text',
  tabSideBySide: 'Side by side',
  refresh: 'Compare again',
  setBaseline: 'Use current as earlier version',
  close: 'Close',
  mode: 'Compare by',
  ignoreWhitespace: 'Ignore spacing',
  largeDocFallback: 'Some long parts are shown as replaced whole.',
  loadError: 'The earlier version could not be loaded.',
  modeWord: 'Word',
  modeLine: 'Paragraph',
  onlyChanges: 'Only changes',
  previousChange: 'Previous change',
  nextChange: 'Next change',
};

const icon = (path: string) =>
  `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${path}</svg>`;

const CSS = `
  .rte-version-diff-overlay {
    --vd-bg: #ffffff; --vd-text: #111827; --vd-muted: #526071; --vd-border: #d8dee7; --vd-field: #8791a0; --vd-subtle: #f5f7fa;
    --vd-accent: #2563eb; --vd-selected: #eaf1ff; --vd-add: #dff5e5; --vd-add-text: #0f5227; --vd-del: #fde4e1; --vd-del-text: #8c1d13;
    --vd-fmt: #ece6fd; --vd-fmt-text: #4c2a94;
    position: fixed; inset: 0; z-index: 10000; display: flex; align-items: center; justify-content: center; padding: 16px;
    background: rgba(15, 23, 42, 0.5); font-size: 14px; line-height: 1.5;
  }
  .rte-version-diff-overlay.rte-ui-theme-dark {
    --vd-bg: #1e2633; --vd-text: #e8edf6; --vd-muted: #aeb9ca; --vd-border: #3a4659; --vd-field: #7d8aa0; --vd-subtle: #263041;
    --vd-selected: #26406e; --vd-add: #1c4a30; --vd-add-text: #c9f2d6; --vd-del: #5c2622; --vd-del-text: #ffd8d3;
    --vd-fmt: #43336f; --vd-fmt-text: #e5dbff;
    background: rgba(2, 8, 20, 0.7); color-scheme: dark;
  }
  .rte-version-diff-overlay, .rte-version-diff-overlay * { box-sizing: border-box; }
  .rte-version-diff-overlay [hidden] { display: none !important; }
  .rte-version-diff-dialog {
    display: flex; flex-direction: column; width: min(1040px, 100%); height: min(780px, 100%); overflow: hidden;
    border: 1px solid var(--vd-border); border-radius: 14px; background: var(--vd-bg); color: var(--vd-text); box-shadow: 0 24px 60px rgba(10, 15, 24, 0.3);
  }
  .rte-version-diff-header { display: flex; align-items: center; justify-content: space-between; padding: 14px 14px 6px 20px; }
  .rte-version-diff-title { margin: 0; font-size: 17px; font-weight: 600; line-height: 1.3; color: inherit; }
  .rte-version-diff-icon {
    display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; padding: 0; border: 0; border-radius: 8px;
    background: transparent; color: var(--vd-muted); cursor: pointer;
  }
  .rte-version-diff-icon:hover:not(:disabled) { background: var(--vd-subtle); color: var(--vd-text); }
  .rte-version-diff-icon:disabled { opacity: 0.45; cursor: default; }
  .rte-version-diff-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; padding: 4px 20px 12px; }
  .rte-version-diff-tools label { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; }
  .rte-version-diff-tools input { width: 16px; height: 16px; margin: 0; accent-color: var(--vd-accent); }
  .rte-version-diff-tabs { display: inline-flex; padding: 3px; border-radius: 9px; background: var(--vd-subtle); }
  .rte-version-diff-tab { min-height: 30px; padding: 3px 12px; border: 0; border-radius: 7px; background: transparent; color: var(--vd-muted); font-size: 13px; cursor: pointer; }
  .rte-version-diff-tab[aria-selected="true"] { background: var(--vd-bg); color: var(--vd-text); font-weight: 600; box-shadow: 0 1px 3px rgba(15, 23, 42, 0.18); }
  .rte-version-diff-select { height: 32px; padding: 0 8px; border: 1px solid var(--vd-field); border-radius: 8px; background: var(--vd-bg); color: inherit; font-size: 13px; }
  .rte-version-diff-bar {
    display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; min-height: 45px; padding: 4px 12px 4px 20px;
    border-top: 1px solid var(--vd-border); border-bottom: 1px solid var(--vd-border); font-size: 13px;
  }
  .rte-version-diff-summary { flex: 1 1 150px; min-width: 0; }
  .rte-version-diff-position { color: var(--vd-muted); }
  .rte-version-diff-body { flex: 1; min-height: 0; overflow: auto; padding: 16px 20px 24px; overflow-wrap: anywhere; }
  .rte-version-diff-empty { margin: 0; padding: 56px 16px; text-align: center; color: var(--vd-muted); }
  .rte-version-diff-empty button { display: block; margin: 14px auto 0; }

  .rte-version-diff-item { padding: 5px 10px; border-left: 3px solid transparent; }
  .rte-version-diff-item[data-change="added"] { border-left-color: #2f9e55; }
  .rte-version-diff-item[data-change="removed"] { border-left-color: #d9483b; }
  .rte-version-diff-item[data-change="changed"] { border-left-color: var(--vd-field); }
  .rte-version-diff-item[data-current="true"] { background: var(--vd-selected); border-radius: 0 8px 8px 0; }
  .rte-version-diff-only .rte-version-diff-item[data-change="same"] { display: none; }
  .rte-version-diff-line { min-height: 1.5em; white-space: pre-wrap; }
  .rte-version-diff-line[data-kind^="Heading"] { font-weight: 600; font-size: 1.12em; }
  .rte-version-diff-line[data-kind="Heading 1"] { font-size: 1.4em; } .rte-version-diff-line[data-kind="Heading 2"] { font-size: 1.25em; }
  .rte-version-diff-line[data-kind="Code block"] { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 13px; }
  .rte-version-diff-line[data-kind$="list item"] { position: relative; padding-left: calc(var(--vd-level, 1) * 20px); }
  .rte-version-diff-line[data-kind$="list item"]::before { content: '\u2022'; position: absolute; left: calc(var(--vd-level, 1) * 20px - 14px); }
  .rte-version-diff-line[data-kind="Numbered list item"]::before { content: '#'; font-size: 12px; color: var(--vd-muted); }
  .rte-version-diff-line[data-kind="Checklist item"]::before { content: '\u2610'; }
  .rte-version-diff-line[data-kind="Checklist item"][data-checked="true"]::before { content: '\u2611'; }
  .rte-version-diff-line[data-quote="true"] { border-left: 2px solid var(--vd-border); padding-left: 12px; }
  .rte-version-diff-row { display: flex; }
  .rte-version-diff-cell { flex: 1 1 0; min-width: 0; padding: 4px 8px; border: 1px solid var(--vd-border); margin-left: -1px; }
  .rte-version-diff-cell[data-header="true"] { font-weight: 600; background: var(--vd-subtle); }
  .rte-version-diff-overlay ins, .rte-version-diff-overlay del, .rte-version-diff-overlay mark { padding: 1px 0; border-radius: 3px; }
  .rte-version-diff-overlay ins { background: var(--vd-add); color: var(--vd-add-text); text-decoration: underline; text-underline-offset: 3px; }
  .rte-version-diff-overlay del { background: var(--vd-del); color: var(--vd-del-text); text-decoration: line-through; }
  .rte-version-diff-overlay mark { background: var(--vd-fmt); color: var(--vd-fmt-text); }
  .rte-version-diff-link { text-decoration: underline; text-underline-offset: 2px; }
  .rte-version-diff-object { display: inline-flex; align-items: center; gap: 6px; padding: 2px 8px; border: 1px solid var(--vd-border); border-radius: 6px; font-size: 13px; vertical-align: middle; }
  .rte-version-diff-object img { max-width: 140px; max-height: 90px; border-radius: 3px; }
  .rte-version-diff-notes { list-style: none; margin: 4px 0 2px; padding: 0; font-size: 12.5px; color: var(--vd-muted); }
  .rte-version-diff-notes li::before { content: ''; display: inline-block; width: 7px; height: 7px; margin-right: 7px; border-radius: 50%; background: #8b6fd6; }

  .rte-version-diff-pair { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 0 16px; }
  .rte-version-diff-heads { position: sticky; top: -16px; z-index: 1; padding: 0 10px 8px; margin-top: -16px; padding-top: 16px; background: var(--vd-bg); font-weight: 600; border-left: 3px solid transparent; }
  .rte-version-diff-footer { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; padding: 12px 20px; border-top: 1px solid var(--vd-border); }
  .rte-version-diff-btn {
    min-height: 36px; padding: 6px 16px; border: 1px solid var(--vd-border); border-radius: 8px; background: var(--vd-bg); color: var(--vd-text);
    font-size: 14px; font-weight: 500; cursor: pointer;
  }
  .rte-version-diff-btn:hover { background: var(--vd-subtle); }
  .rte-version-diff-btn-primary { border-color: transparent; background: #2563eb; color: #ffffff; }
  .rte-version-diff-btn-primary:hover { background: #1d4ed8; }
  .rte-version-diff-overlay :is(button, input, select, [tabindex]):focus-visible { outline: 2px solid var(--vd-accent); outline-offset: 2px; }
  .rte-version-diff-overlay.rte-ui-theme-dark :is(button, input, select, [tabindex]):focus-visible { outline-color: #8ab4ff; }
  @media (max-width: 640px) {
    .rte-version-diff-overlay { align-items: flex-end; padding: 0; }
    .rte-version-diff-dialog { height: 94vh; border-radius: 16px 16px 0 0; }
    .rte-version-diff-body { padding: 12px 10px 20px; }
    .rte-version-diff-tab { min-height: 36px; }
    .rte-version-diff-select { height: 40px; font-size: 16px; }
    .rte-version-diff-pair { gap: 0 8px; font-size: 13px; }
    .rte-version-diff-btn { min-height: 42px; flex: 1 1 auto; }
  }
`;

function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = createStyleElement();
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

function button(className: string, text: string, onClick: () => void): HTMLButtonElement {
  const element = el('button', className, text);
  element.type = 'button';
  element.addEventListener('click', onClick);
  return element;
}

// ---- Drawing. Everything is built from the model as text, never as HTML, so an earlier version from a server cannot
// bring anything with it.

const FORMATS: Array<[string, keyof HTMLElementTagNameMap]> = [
  ['Bold', 'strong'], ['Italic', 'em'], ['Underline', 'u'], ['Strikethrough', 's'], ['Code', 'code'], ['Subscript', 'sub'], ['Superscript', 'sup'],
];
const SAFE_IMAGE = /^(?:https?:|blob:|data:image\/|\/|\.|[^:]*$)/i;

function drawObject(token: Token): HTMLElement {
  const box = el('span', 'rte-version-diff-object');
  const name = token.props['Alternative text'] ?? token.props.Title;
  const file = token.src && !token.src.startsWith('data:') ? token.src.split(/[?#]/)[0].split('/').filter(Boolean).pop() ?? '' : '';
  if (token.text === 'Image' && token.src && SAFE_IMAGE.test(token.src.trim())) {
    const image = el('img');
    image.alt = '';
    image.loading = 'lazy';
    image.src = token.src;
    box.append(image);
  }
  box.append([token.text, name && name !== 'on' ? name : file].filter(Boolean).join(': '));
  return box;
}

function drawTokens(tokens: Token[]): DocumentFragment {
  const fragment = document.createDocumentFragment();
  let index = 0;
  while (index < tokens.length) {
    const token = tokens[index];
    if (token.kind === 'object') {
      fragment.append(drawObject(token));
      index += 1;
      continue;
    }
    // Neighbours with the same formatting go together.
    const look = (item: Token) => FORMATS.map(([name]) => (item.props[name] ? 1 : 0)).join('') + (item.props.Link ?? '');
    let text = '';
    const first = look(token);
    while (index < tokens.length && tokens[index].kind !== 'object' && look(tokens[index]) === first) text += tokens[index++].text;
    let node: Node = document.createTextNode(text);
    for (const [name, tag] of FORMATS) {
      if (!token.props[name]) continue;
      const wrapper = el(tag);
      wrapper.append(node);
      node = wrapper;
    }
    if (token.props.Link) {
      const link = el('span', 'rte-version-diff-link');
      link.title = token.props.Link;
      link.append(node);
      node = link;
    }
    fragment.append(node);
  }
  return fragment;
}

const PART_TAG = { insert: 'ins', delete: 'del', format: 'mark' } as const;

function drawPart(part: Part, tokens: Token[]): Node {
  const drawn = drawTokens(tokens);
  if (part.type === 'equal' || tokens.length === 0) return drawn;
  const wrapper = el(PART_TAG[part.type]);
  if (part.notes) wrapper.title = part.notes.join('\n');
  wrapper.append(drawn);
  return wrapper;
}

function drawLine({ kind, props }: Block, parts: Part[]): HTMLElement {
  if (kind === 'Table row') {
    const row = el('div', 'rte-version-diff-row');
    let cell: HTMLElement | null = null;
    for (const part of parts) {
      let run: Token[] = [];
      const flush = () => {
        if (run.length && cell) cell.append(drawPart(part, run));
        run = [];
      };
      for (const token of part.tokens) {
        if (token.kind !== 'cell') {
          run.push(token);
          continue;
        }
        flush();
        cell = el('div', 'rte-version-diff-cell');
        if (token.props['Header cell']) cell.dataset.header = 'true';
        row.append(cell);
      }
      flush();
    }
    return row;
  }
  const line = el('div', 'rte-version-diff-line');
  line.dataset.kind = kind;
  if (props['List level']) line.style.setProperty('--vd-level', props['List level']);
  if (props.Checked && props.Checked !== 'false') line.dataset.checked = 'true';
  if (props.Inside?.includes('quotation')) line.dataset.quote = 'true';
  parts.forEach((part) => line.append(drawPart(part, part.tokens)));
  return line;
}

const quote = (tokens: Token[]) => {
  const text = tokens.map((token) => token.text).join('').trim();
  if (!text) return tokens.some((token) => token.kind === 'cell') ? 'Table cell' : 'Spacing';
  return `\u201c${text.length > 40 ? `${text.slice(0, 40)}\u2026` : text}\u201d`;
};

function drawNotes(item: DiffItem): HTMLElement | null {
  const notes = [...item.notes, ...item.parts.flatMap((part) => (part.type === 'format' ? [`${quote(part.tokens)}: ${part.notes!.join('; ')}`] : []))];
  if ((item.type === 'added' || item.type === 'removed') && item.parts.length === 0) notes.push(`Empty ${item.block.kind.toLowerCase()} ${item.type}`);
  if (notes.length === 0) return null;
  const list = el('ul', 'rte-version-diff-notes');
  list.append(...notes.map((note) => el('li', '', note)));
  return list;
}

// ----

const count = (value: number, one: string, many = `${one}s`) => `${value} ${value === 1 ? one : many}`;

function summaryOf(result: DiffResult): string {
  const words = [
    result.wordsAdded ? `${count(result.wordsAdded, 'word')} added` : '',
    result.wordsRemoved ? `${count(result.wordsRemoved, 'word')} removed` : '',
  ].filter(Boolean);
  return [count(result.changes, 'change'), ...words].join(' \u00b7 ');
}

export interface DiffDialogContext {
  content: HTMLElement;
  options: VersionDiffPluginOptions;
  args: VersionDiffOpenArgs;
  loadBaseline: () => Promise<string>;
  /** Makes the current text the earlier version, and returns it. */
  setBaseline: () => string;
}

let closeOpenDialog: (() => void) | null = null;
let idCounter = 0;

export function openDiffDialog({ content, options, args, loadBaseline, setBaseline }: DiffDialogContext): void {
  closeOpenDialog?.();
  ensureStyles();
  const savedRange = selectionRangeIn(content);
  const labels: Required<VersionDiffLabels> = { ...LABELS, ...options.labels };
  const id = `rte-version-diff-${++idCounter}`;

  let mode = args.mode ?? options.mode ?? 'word';
  let ignoreWhitespace = args.ignoreWhitespace ?? options.ignoreWhitespace !== false;
  let view: 'inline' | 'side' = 'inline';
  let baseline: string | null = null;
  let result: DiffResult | null = null;
  let changed: HTMLElement[] = [];
  let current = -1;

  const overlay = el('div', 'rte-version-diff-overlay');
  initDialogOverlay(overlay);
  if (content.closest(DARK_THEME_SELECTOR)) overlay.classList.add('rte-ui-theme-dark');
  const dialog = el('div', 'rte-version-diff-dialog');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', `${id}-title`);

  const close = () => {
    if (closeOpenDialog !== close) return;
    closeOpenDialog = null;
    document.removeEventListener('keydown', onKeydown, true);
    overlay.remove();
  };
  const cancel = () => {
    close();
    returnFocusToText(content, savedRange);
  };
  const onKeydown = (event: KeyboardEvent) => {
    // Something else took the dialog away, such as the page it was on.
    if (!overlay.isConnected) return close();
    if (event.key !== 'Escape' || event.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    cancel();
  };

  // ---- Header and choices
  const header = el('div', 'rte-version-diff-header');
  const title = el('h2', 'rte-version-diff-title', labels.title);
  title.id = `${id}-title`;
  const closeIcon = button('rte-version-diff-icon rte-version-diff-close', '', cancel);
  closeIcon.setAttribute('aria-label', labels.close);
  closeIcon.innerHTML = icon('<path d="M6 6l12 12M18 6L6 18"/>');
  header.append(title, closeIcon);

  const tools = el('div', 'rte-version-diff-tools');
  const tabs = el('div', 'rte-version-diff-tabs');
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', labels.title);
  const body = el('div', 'rte-version-diff-body');
  body.id = `${id}-body`;
  body.setAttribute('role', 'tabpanel');
  body.tabIndex = 0;
  const tabButtons = (['inline', 'side'] as const).map((name) => {
    const tab = button('rte-version-diff-tab', name === 'inline' ? labels.tabInline : labels.tabSideBySide, () => setView(name));
    tab.id = `${id}-${name}`;
    tab.dataset.tab = name;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', body.id);
    return tab;
  });
  tabs.append(...tabButtons);
  tabs.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    setView(view === 'inline' ? 'side' : 'inline');
    tabButtons[view === 'inline' ? 0 : 1].focus();
  });

  const modeLabel = el('label', '', labels.mode);
  const select = el('select', 'rte-version-diff-select');
  for (const [value, text] of [['word', labels.modeWord], ['line', labels.modeLine]]) {
    const option = el('option', '', text);
    option.value = value;
    select.append(option);
  }
  select.value = mode;
  select.addEventListener('change', () => {
    mode = select.value === 'line' ? 'line' : 'word';
    compare();
  });
  modeLabel.append(select);

  const checkbox = (className: string, text: string, checked: boolean, onChange: (checked: boolean) => void) => {
    const label = el('label');
    const input = el('input', className);
    input.type = 'checkbox';
    input.checked = checked;
    input.addEventListener('change', () => onChange(input.checked));
    label.append(input, text);
    return label;
  };
  tools.append(
    tabs,
    modeLabel,
    checkbox('rte-version-diff-ignore-ws', labels.ignoreWhitespace, ignoreWhitespace, (checked) => {
      ignoreWhitespace = checked;
      compare();
    }),
    checkbox('rte-version-diff-only-changes', labels.onlyChanges, false, (checked) => {
      body.classList.toggle('rte-version-diff-only', checked);
    }),
  );

  // ---- What was found, and stepping through it
  const bar = el('div', 'rte-version-diff-bar');
  const summary = el('div', 'rte-version-diff-summary');
  summary.setAttribute('role', 'status');
  const position = el('span', 'rte-version-diff-position');
  position.setAttribute('aria-live', 'polite');
  const step = (by: number, label: string, path: string) => {
    const element = button('rte-version-diff-icon', '', () => goTo(current < 0 ? (by > 0 ? 0 : changed.length - 1) : (current + by + changed.length) % changed.length));
    element.setAttribute('aria-label', label);
    element.title = label;
    element.innerHTML = icon(path);
    return element;
  };
  const previous = step(-1, labels.previousChange, '<path d="M6 15l6-6 6 6"/>');
  const next = step(1, labels.nextChange, '<path d="M6 9l6 6 6-6"/>');
  bar.append(summary, position, previous, next);

  const footer = el('div', 'rte-version-diff-footer');
  footer.append(
    button('rte-version-diff-btn rte-version-diff-set-baseline', labels.setBaseline, () => {
      baseline = setBaseline();
      args = { ...args, baselineHtml: undefined };
      compare();
    }),
    button('rte-version-diff-btn', labels.refresh, () => void load()),
    button('rte-version-diff-btn rte-version-diff-btn-primary', labels.close, cancel),
  );

  function goTo(index: number): void {
    changed[current]?.removeAttribute('data-current');
    current = index;
    const target = changed[index];
    if (!target) return;
    target.setAttribute('data-current', 'true');
    target.scrollIntoView?.({ block: 'center' });
    position.textContent = `${index + 1} of ${changed.length}`;
  }

  function message(text: string, retry = false): void {
    result = null;
    changed = [];
    current = -1;
    position.textContent = '';
    summary.textContent = retry ? text : '';
    previous.disabled = next.disabled = true;
    const paragraph = el('div', 'rte-version-diff-empty', text);
    if (retry) paragraph.append(button('rte-version-diff-btn', 'Try again', () => void load()));
    body.replaceChildren(paragraph);
  }

  function draw(): void {
    tabButtons.forEach((tab) => {
      const selected = tab.dataset.tab === view;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
    });
    body.setAttribute('aria-labelledby', `${id}-${view}`);
    if (!result) return;
    changed = [];
    current = -1;
    const items = result.items.map((item) => {
      const node = el('div', 'rte-version-diff-item');
      node.dataset.change = item.type;
      if (view === 'inline') node.append(drawLine(item.block, item.parts));
      else {
        const pair = el('div', 'rte-version-diff-pair');
        for (const side of ['baseline', 'current'] as const) {
          const cell = el('div');
          cell.dataset.side = side;
          const missing = item.type === (side === 'baseline' ? 'added' : 'removed');
          if (missing) {
            // Nothing on this side.
          } else if (side === 'current') {
            cell.append(drawLine(item.block, item.parts.filter((part) => part.type !== 'delete')));
          } else {
            const parts = item.parts.filter((part) => part.type !== 'insert').map((part) => (part.before ? { ...part, tokens: part.before } : part));
            cell.append(drawLine(item.before ?? item.block, parts));
          }
          pair.append(cell);
        }
        node.append(pair);
      }
      const notes = drawNotes(item);
      if (notes) node.append(notes);
      if (item.type !== 'same') changed.push(node);
      return node;
    });
    const parts: HTMLElement[] = [];
    if (view === 'side') {
      const heads = el('div', 'rte-version-diff-pair rte-version-diff-heads');
      heads.append(el('div', '', labels.baseline), el('div', '', labels.current));
      parts.push(heads);
    }
    body.replaceChildren(...parts, ...items);
    position.textContent = '';
    previous.disabled = next.disabled = changed.length === 0;
  }

  function setView(name: 'inline' | 'side'): void {
    if (view === name) return;
    view = name;
    draw();
    body.scrollTop = 0;
  }

  function compare(): void {
    if (baseline === null) return;
    const now = getCleanEditorHTML(content);
    const found = compareBlocks(readBlocks(baseline, { ignoreWhitespace }), readBlocks(now, { ignoreWhitespace }), {
      mode,
      maxTokens: Math.max(200, options.maxTokens ?? 1200),
      maxMatrixSize: Math.max(50_000, options.maxMatrixSize ?? 1_000_000),
    });
    if (found.changes === 0) {
      message(labels.noChanges);
      // Not the same HTML, though nothing a reader would see: say so rather than let someone rely on "no differences".
      if (baseline.trim() !== now.trim()) {
        body.firstElementChild!.append(el('br'), ignoreWhitespace ? 'Only spacing, or how the HTML is written, is different.' : 'Only how the HTML is written is different.');
      }
      summary.textContent = labels.noChanges;
      return;
    }
    result = found;
    summary.textContent = `${summaryOf(found)}${found.simplified ? `. ${labels.largeDocFallback}` : ''}`;
    draw();
  }

  let request = 0;
  async function load(): Promise<void> {
    const mine = ++request;
    message(labels.loading);
    try {
      const html = await loadBaseline();
      if (mine !== request || closeOpenDialog !== close) return;
      baseline = html;
    } catch (error) {
      if (mine !== request || closeOpenDialog !== close) return;
      console.error('[VersionDiffPlugin] getBaselineHtml failed:', error);
      const hadFocus = body.contains(deepActiveElement());
      message(labels.loadError, true);
      if (hadFocus) body.querySelector('button')?.focus();
      return;
    }
    compare();
  }

  dialog.append(header, tools, bar, body, footer);
  overlay.append(dialog);
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) cancel();
  });
  closeOpenDialog = close;
  mountOverlay(overlay);
  document.addEventListener('keydown', onKeydown, true);
  draw();
  tabButtons[0].focus();
  void load();
}
