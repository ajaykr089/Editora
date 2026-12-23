import { cleanPaste } from '@editora/paste-cleaner';
import { BLOCK_ELEMENTS, readTextBlocks } from '../../shared/blockText';
import { notify } from '../../shared/notify';
import { parseHtmlInert } from '../../shared/parseHtml';
import type { Plugin } from '@editora/core';
import { EditorOptions, initEditor, soleEditor } from '../../shared/editorPlugins';
import { dockPanel, undockPanel } from '../../shared/panelDock';
import { countOf, setSwitch } from '../../shared/uiKit';
import { createStyleElement } from '../../shared/injectedStyles';
import { activeSelection } from '../../shared/shadowSelection';

const EDITOR_CONTENT_SELECTOR = '.rte-content, .editora-content';
const EDITOR_HOST_SELECTOR = '[data-editora-editor], .rte-editor, .editora-editor, editora-editor';
const COMMAND_EDITOR_CONTEXT_KEY = '__editoraCommandEditorRoot';
const STYLE_ID = 'rte-smart-paste-styles';
const PANEL_CLASS = 'rte-smart-paste-panel';
const TOOLBAR_GROUP_CLASS = 'smart-paste';
const LEGACY_TOOLBAR_GROUP_CLASS = 'smartPaste';
const DARK_THEME_SELECTOR = ':is([data-theme="dark"], .dark, .editora-theme-dark, .rte-theme-dark)';
const SHOW_COMMENT_NODE_FILTER = typeof NodeFilter !== 'undefined' ? NodeFilter.SHOW_COMMENT : 128;
const SMART_PASTE_HANDLED_KEY = '__editoraSmartPasteHandled';

const BLOCKED_TAGS = new Set([
  'script',
  'style',
  'meta',
  'link',
  'object',
  'embed',
  'iframe',
  'svg',
  'canvas',
  'math',
  'form',
  'input',
  'button',
  'textarea',
  'select',
  'option',
]);

const TABLE_TAGS = new Set(['table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'colgroup', 'col']);
const SEMANTIC_INLINE_TAGS = new Set(['span', 'font']);
const SAFE_URL_PROTOCOL = /^(https?:|mailto:|tel:|#|\/)/i;
const SAFE_DATA_IMAGE = /^data:image\/(?:png|gif|jpeg|jpg|webp);base64,/i;
const SAFE_STYLE_PROP = new Set([
  'color',
  'background-color',
  'font-weight',
  'font-style',
  'text-decoration',
  'text-align',
  'font-size',
  'font-family',
  'line-height',
  'letter-spacing',
  'word-spacing',
  'white-space',
  'vertical-align',
  'margin-left',
  'margin-right',
  'margin-top',
  'margin-bottom',
  'padding-left',
  'padding-right',
  'padding-top',
  'padding-bottom',
  'text-indent',
  'border',
  'border-top',
  'border-right',
  'border-bottom',
  'border-left',
  'border-color',
  'border-width',
  'border-style',
  'list-style-type',
]);

export type SmartPasteProfile = 'fidelity' | 'balanced' | 'plain';
export type SmartPasteSource = 'word' | 'google-docs' | 'html' | 'plain';

export interface SmartPasteLabels {
  panelTitle?: string;
  /** @deprecated The panel is named by `panelTitle`. */
  panelAriaLabel?: string;
  enabledText?: string;
  disabledText?: string;
  toggleOnText?: string;
  toggleOffText?: string;
  /** @deprecated The panel no longer shows this text. */
  cycleProfileText?: string;
  profileLabel?: string;
  fidelityText?: string;
  balancedText?: string;
  plainText?: string;
  lastPasteHeading?: string;
  lastPasteEmptyText?: string;
  lastPasteSourceLabel?: string;
  lastPasteProfileLabel?: string;
  lastPasteRemovedLabel?: string;
  lastPasteCharsLabel?: string;
  closeText?: string;
  shortcutText?: string;
  readonlyMessage?: string;
}

export interface SmartPasteProfileOptions {
  keepStyles?: boolean;
  keepClasses?: boolean;
  keepDataAttributes?: boolean;
  preserveTables?: boolean;
}

export interface SmartPastePluginOptions {
  enabled?: boolean;
  defaultProfile?: SmartPasteProfile;
  maxHtmlLength?: number;
  removeComments?: boolean;
  normalizeWhitespace?: boolean;
  profileOptions?: Partial<Record<SmartPasteProfile, SmartPasteProfileOptions>>;
  labels?: SmartPasteLabels;
  normalizeText?: (value: string) => string;
}

interface ResolvedSmartPasteProfileOptions {
  keepStyles: boolean;
  keepClasses: boolean;
  keepDataAttributes: boolean;
  preserveTables: boolean;
}

interface ResolvedSmartPasteOptions {
  enabled: boolean;
  defaultProfile: SmartPasteProfile;
  maxHtmlLength: number;
  removeComments: boolean;
  normalizeWhitespace: boolean;
  labels: Required<SmartPasteLabels>;
  normalizeText: (value: string) => string;
  profileOptions: Record<SmartPasteProfile, ResolvedSmartPasteProfileOptions>;
}

export interface SmartPasteReport {
  source: SmartPasteSource;
  profile: SmartPasteProfile;
  inputHtmlLength: number;
  outputHtmlLength: number;
  outputTextLength: number;
  removedElements: number;
  removedAttributes: number;
  removedComments: number;
  normalizedStyles: number;
  createdAt: string;
}

interface SmartPasteRuntimeState {
  enabled: boolean;
  profile: SmartPasteProfile;
  lastReport: SmartPasteReport | null;
}

interface SanitizeCounters {
  removedElements: number;
  removedAttributes: number;
  removedComments: number;
  normalizedStyles: number;
}

interface ProcessedPasteResult {
  mode: 'html' | 'text';
  value: string;
  report: SmartPasteReport;
  /** What could not be pasted, in words for the author. */
  warnings?: string[];
}

const PROFILE_HELP: Record<SmartPasteProfile, string> = {
  fidelity: 'Keeps headings, lists, tables, links, and the colours, sizes and fonts of the original.',
  balanced: 'Keeps headings, lists, tables and links. The text takes this document\'s own look.',
  plain: 'Keeps the words and the line breaks only.',
};

const SOURCE_NAMES: Record<SmartPasteSource, string> = {
  word: 'Microsoft Word',
  'google-docs': 'Google Docs',
  html: 'A web page or app',
  plain: 'Plain text',
};

const defaultLabels: Required<SmartPasteLabels> = {
  panelTitle: 'Smart paste',
  panelAriaLabel: 'Smart paste panel',
  enabledText: 'Clean up what I paste',
  disabledText: 'Clean up what I paste',
  toggleOnText: 'Clean up what I paste',
  toggleOffText: 'Clean up what I paste',
  cycleProfileText: '',
  profileLabel: 'What to keep',
  fidelityText: 'Formatting',
  balancedText: 'Structure',
  plainText: 'Text only',
  lastPasteHeading: 'Last paste',
  lastPasteEmptyText: 'Nothing pasted yet.',
  lastPasteSourceLabel: 'From',
  lastPasteProfileLabel: 'Kept',
  lastPasteRemovedLabel: 'Cleaned up',
  lastPasteCharsLabel: 'Text',
  closeText: 'Close',
  shortcutText: '',
  readonlyMessage: 'The document is read-only, so nothing was pasted.',
};

const defaultProfileOptions: Record<SmartPasteProfile, ResolvedSmartPasteProfileOptions> = {
  fidelity: {
    keepStyles: true,
    keepClasses: false,
    keepDataAttributes: false,
    preserveTables: true,
  },
  balanced: {
    keepStyles: false,
    keepClasses: false,
    keepDataAttributes: false,
    preserveTables: true,
  },
  plain: {
    keepStyles: false,
    keepClasses: false,
    keepDataAttributes: false,
    preserveTables: false,
  },
};

const optionsByEditor = new EditorOptions<ResolvedSmartPasteOptions>();
const stateByEditor = new WeakMap<HTMLElement, SmartPasteRuntimeState>();
const panelByEditor = new Map<HTMLElement, HTMLElement>();
const panelVisibleByEditor = new WeakMap<HTMLElement, boolean>();
const pasteHandlerByEditor = new WeakMap<HTMLElement, (event: ClipboardEvent) => void>();
const trackedEditors = new Set<HTMLElement>();

let pluginInstanceCount = 0;
let panelSequence = 0;
let fallbackOptions: ResolvedSmartPasteOptions | null = null;
let lastActiveEditor: HTMLElement | null = null;

let globalFocusInHandler: ((event: FocusEvent) => void) | null = null;
let globalKeydownHandler: ((event: KeyboardEvent) => void) | null = null;
let globalMutationObserver: MutationObserver | null = null;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function defaultNormalizeText(value: string): string {
  return value.replace(/\u00A0/g, ' ').replace(/\r\n?/g, '\n');
}

function normalizeProfile(value: unknown): SmartPasteProfile {
  if (value === 'balanced' || value === 'plain') return value;
  return 'fidelity';
}

function normalizeProfileOptions(
  raw: SmartPasteProfileOptions | undefined,
  fallback: ResolvedSmartPasteProfileOptions,
): ResolvedSmartPasteProfileOptions {
  return {
    keepStyles: raw?.keepStyles ?? fallback.keepStyles,
    keepClasses: raw?.keepClasses ?? fallback.keepClasses,
    keepDataAttributes: raw?.keepDataAttributes ?? fallback.keepDataAttributes,
    preserveTables: raw?.preserveTables ?? fallback.preserveTables,
  };
}

function normalizeOptions(raw: SmartPastePluginOptions = {}): ResolvedSmartPasteOptions {
  const profileOptions = raw.profileOptions || {};

  return {
    enabled: raw.enabled !== false,
    defaultProfile: normalizeProfile(raw.defaultProfile),
    maxHtmlLength: Math.max(8_000, Math.min(800_000, Number(raw.maxHtmlLength ?? 220_000))),
    removeComments: raw.removeComments !== false,
    normalizeWhitespace: raw.normalizeWhitespace !== false,
    labels: {
      ...defaultLabels,
      ...(raw.labels || {}),
    },
    normalizeText: raw.normalizeText || defaultNormalizeText,
    profileOptions: {
      fidelity: normalizeProfileOptions(profileOptions.fidelity, defaultProfileOptions.fidelity),
      balanced: normalizeProfileOptions(profileOptions.balanced, defaultProfileOptions.balanced),
      plain: normalizeProfileOptions(profileOptions.plain, defaultProfileOptions.plain),
    },
  };
}

function toRawOptions(options: ResolvedSmartPasteOptions): SmartPastePluginOptions {
  return {
    enabled: options.enabled,
    defaultProfile: options.defaultProfile,
    maxHtmlLength: options.maxHtmlLength,
    removeComments: options.removeComments,
    normalizeWhitespace: options.normalizeWhitespace,
    labels: { ...options.labels },
    normalizeText: options.normalizeText,
    profileOptions: {
      fidelity: { ...options.profileOptions.fidelity },
      balanced: { ...options.profileOptions.balanced },
      plain: { ...options.profileOptions.plain },
    },
  };
}

function resolveEditorRoot(editor: HTMLElement): HTMLElement {
  const root = editor.closest(EDITOR_HOST_SELECTOR);
  return (root as HTMLElement) || editor;
}

function resolveContentFromHost(host: Element | null): HTMLElement | null {
  if (!host) return null;
  if (host.matches(EDITOR_CONTENT_SELECTOR)) return host as HTMLElement;
  const content = host.querySelector(EDITOR_CONTENT_SELECTOR);
  return content instanceof HTMLElement ? content : null;
}

function consumeCommandEditorContext(): HTMLElement | null {
  if (typeof window === 'undefined') return null;
  const explicitContext = (window as any)[COMMAND_EDITOR_CONTEXT_KEY] as HTMLElement | null | undefined;
  if (!(explicitContext instanceof HTMLElement)) return null;
  (window as any)[COMMAND_EDITOR_CONTEXT_KEY] = null;

  const direct = resolveContentFromHost(explicitContext);
  if (direct) return direct;

  const host = explicitContext.closest(EDITOR_HOST_SELECTOR);
  if (host) {
    const content = resolveContentFromHost(host);
    if (content) return content;
  }

  const nearestEditable = explicitContext.closest(EDITOR_CONTENT_SELECTOR);
  return nearestEditable instanceof HTMLElement ? nearestEditable : null;
}

function resolveToolbarScopeRoot(editor: HTMLElement): HTMLElement {
  const dataHost = editor.closest('[data-editora-editor]') as HTMLElement | null;
  if (dataHost && resolveContentFromHost(dataHost) === editor) {
    return dataHost;
  }

  let current: HTMLElement | null = editor;
  while (current) {
    if (current.matches(EDITOR_HOST_SELECTOR)) {
      if (current === editor || resolveContentFromHost(current) === editor) {
        return current;
      }
    }
    current = current.parentElement;
  }

  return resolveEditorRoot(editor);
}

function getElementFromNode(node: Node | null): HTMLElement | null {
  if (!node) return null;
  return node.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : node.parentElement;
}

function resolveEditorFromContext(
  context?: { editorElement?: unknown; contentElement?: unknown },
  allowFirstMatch = true,
  allowLastActive = true,
): HTMLElement | null {
  pruneDisconnectedEditors();

  if (context?.contentElement instanceof HTMLElement) return context.contentElement;

  if (context?.editorElement instanceof HTMLElement) {
    const content = resolveContentFromHost(context.editorElement);
    if (content) return content;
  }

  const explicitContext = consumeCommandEditorContext();
  if (explicitContext) return explicitContext;

  const selection = activeSelection();
  if (selection && selection.rangeCount > 0) {
    const element = getElementFromNode(selection.getRangeAt(0).startContainer);
    const content = element?.closest(EDITOR_CONTENT_SELECTOR) as HTMLElement | null;
    if (content) return content;
  }

  const active = document.activeElement as HTMLElement | null;
  if (active) {
    if (active.matches(EDITOR_CONTENT_SELECTOR)) return active;
    const content = active.closest(EDITOR_CONTENT_SELECTOR) as HTMLElement | null;
    if (content) return content;
  }

  if (allowLastActive) {
    if (lastActiveEditor && lastActiveEditor.isConnected) return lastActiveEditor;
    if (lastActiveEditor && !lastActiveEditor.isConnected) lastActiveEditor = null;
  }

  if (!allowFirstMatch) return null;
  return soleEditor(EDITOR_CONTENT_SELECTOR);
}

function resolveEditorFromKeyboardEvent(event: KeyboardEvent): HTMLElement | null {
  const target = event.target as HTMLElement | null;
  if (target) {
    const fromTarget = target.closest(EDITOR_CONTENT_SELECTOR) as HTMLElement | null;
    if (fromTarget) return fromTarget;
  }

  const selection = activeSelection();
  if (selection && selection.rangeCount > 0) {
    const element = getElementFromNode(selection.getRangeAt(0).startContainer);
    const fromSelection = element?.closest(EDITOR_CONTENT_SELECTOR) as HTMLElement | null;
    if (fromSelection) return fromSelection;
  }

  return null;
}

function isThemeDarkFromElement(element: Element | null): boolean {
  if (!element) return false;

  const themeAttr = (element.getAttribute('data-theme') || element.getAttribute('theme') || '').toLowerCase();
  if (themeAttr === 'dark') return true;

  return (
    element.classList.contains('dark') ||
    element.classList.contains('editora-theme-dark') ||
    element.classList.contains('rte-theme-dark')
  );
}

function shouldUseDarkTheme(editor: HTMLElement): boolean {
  const root = resolveEditorRoot(editor);
  if (isThemeDarkFromElement(root)) return true;

  const scoped = root.closest('[data-theme], [theme], .dark, .editora-theme-dark, .rte-theme-dark');
  if (isThemeDarkFromElement(scoped)) return true;

  return isThemeDarkFromElement(document.documentElement) || isThemeDarkFromElement(document.body);
}

function isEditorReadonly(editor: HTMLElement): boolean {
  return editor.getAttribute('contenteditable') === 'false' || editor.getAttribute('data-readonly') === 'true';
}

function setCommandButtonActiveState(editor: HTMLElement, command: string, active: boolean): void {
  const root = resolveToolbarScopeRoot(editor);
  const buttons = Array.from(
    root.querySelectorAll(
      `.rte-toolbar-button[data-command="${command}"], .editora-toolbar-button[data-command="${command}"]`,
    ),
  ) as HTMLElement[];

  buttons.forEach((button) => {
    button.classList.toggle('active', active);
    button.setAttribute('data-active', active ? 'true' : 'false');
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

function ensureEditorState(editor: HTMLElement, options: ResolvedSmartPasteOptions): SmartPasteRuntimeState {
  if (!optionsByEditor.has(editor)) {
    optionsByEditor.set(editor, options);
  }

  let state = stateByEditor.get(editor);
  if (!state) {
    state = {
      enabled: options.enabled,
      profile: options.defaultProfile,
      lastReport: null,
    };
    stateByEditor.set(editor, state);
  }

  attachEditorPasteHandler(editor);
  trackedEditors.add(editor);
  return state;
}

function detachEditorPasteHandler(editor: HTMLElement): void {
  const handler = pasteHandlerByEditor.get(editor);
  if (!handler) return;

  editor.removeEventListener('paste', handler as EventListener, true);
  pasteHandlerByEditor.delete(editor);
}

function cleanupEditorState(editor: HTMLElement): void {
  detachEditorPasteHandler(editor);

  panelByEditor.get(editor)?.remove();
  panelByEditor.delete(editor);
  panelVisibleByEditor.delete(editor);
  optionsByEditor.delete(editor);
  stateByEditor.delete(editor);
  trackedEditors.delete(editor);

  if (lastActiveEditor === editor) {
    lastActiveEditor = null;
  }
}

function pruneDisconnectedEditors(): void {
  const editors = Array.from(trackedEditors);
  editors.forEach((editor) => {
    if (editor.isConnected) return;
    cleanupEditorState(editor);
  });
}

function mutationTouchesEditorRemoval(records: MutationRecord[]): boolean {
  for (let index = 0; index < records.length; index += 1) {
    const record = records[index];
    if (record.type !== 'childList' || record.removedNodes.length === 0) continue;

    for (let nodeIndex = 0; nodeIndex < record.removedNodes.length; nodeIndex += 1) {
      const node = record.removedNodes[nodeIndex];
      if (node.nodeType !== Node.ELEMENT_NODE) continue;

      const element = node as Element;
      if (
        element.matches?.(EDITOR_CONTENT_SELECTOR) ||
        element.matches?.(`.${PANEL_CLASS}`) ||
        element.querySelector?.(EDITOR_CONTENT_SELECTOR) ||
        element.querySelector?.(`.${PANEL_CLASS}`)
      ) {
        return true;
      }
    }
  }

  return false;
}

function isPanelVisible(editor: HTMLElement): boolean {
  return panelVisibleByEditor.get(editor) === true;
}

function setPanelLiveMessage(panel: HTMLElement, message: string): void {
  const live = panel.querySelector<HTMLElement>('.rte-smart-paste-live');
  if (live) live.textContent = message;
}

function normalizePlainText(
  value: string,
  options: ResolvedSmartPasteOptions,
): string {
  const base = options.normalizeText(value);
  if (!options.normalizeWhitespace) return base;

  const collapsed = base
    .split('\n')
    .map((line) => line.replace(/[\t ]+/g, ' ').trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');

  return collapsed.trim();
}

function isWordLikeHTML(html: string): boolean {
  return /class=["'][^"']*Mso|xmlns:w=|urn:schemas-microsoft-com:office|<o:p\b/i.test(html);
}

function isGoogleDocsHTML(html: string): boolean {
  return /id=["']docs-internal-guid|docs-\w+|data-sheets-value|data-sheets-userformat/i.test(html);
}

function detectSource(html: string, plainText: string): SmartPasteSource {
  if (!html) return plainText ? 'plain' : 'html';
  if (isWordLikeHTML(html)) return 'word';
  if (isGoogleDocsHTML(html)) return 'google-docs';
  return 'html';
}

function sanitizeClassValue(value: string): string {
  const tokens = value
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean)
    .filter((token) => !/^mso/i.test(token))
    .filter((token) => !/^docs-/i.test(token))
    .filter((token) => !/^c\d+$/i.test(token));

  return tokens.join(' ');
}

function sanitizeStyleValue(value: string): { value: string; changed: boolean } {
  if (!value) return { value: '', changed: false };

  const declarations = value.split(';');
  const safe: string[] = [];
  let changed = false;

  declarations.forEach((declaration) => {
    const separator = declaration.indexOf(':');
    if (separator <= 0) {
      if (declaration.trim()) changed = true;
      return;
    }

    const property = declaration.slice(0, separator).trim().toLowerCase();
    const cssValue = declaration.slice(separator + 1).trim();
    if (!property || !cssValue) {
      changed = true;
      return;
    }

    if (!SAFE_STYLE_PROP.has(property)) {
      changed = true;
      return;
    }

    if (/expression\s*\(|javascript\s*:|vbscript\s*:|url\s*\(/i.test(cssValue)) {
      changed = true;
      return;
    }

    safe.push(`${property}: ${cssValue}`);
  });

  return {
    value: safe.join('; '),
    changed,
  };
}

function sanitizeUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';

  if (SAFE_URL_PROTOCOL.test(trimmed)) return trimmed;
  if (SAFE_DATA_IMAGE.test(trimmed)) return trimmed;
  return '';
}

function unwrapElement(element: HTMLElement): void {
  const parent = element.parentNode;
  if (!parent) return;

  while (element.firstChild) {
    parent.insertBefore(element.firstChild, element);
  }

  parent.removeChild(element);
}

function sanitizeHTMLElement(
  element: HTMLElement,
  profileOptions: ResolvedSmartPasteProfileOptions,
  source: SmartPasteSource,
  counters: SanitizeCounters,
): void {
  const tag = element.tagName.toLowerCase();

  if (BLOCKED_TAGS.has(tag)) {
    counters.removedElements += 1;
    element.remove();
    return;
  }

  if (!profileOptions.preserveTables && TABLE_TAGS.has(tag)) {
    // Cells become paragraphs: side by side their words would run together.
    if (tag === 'td' || tag === 'th') {
      const paragraph = document.createElement('p');
      paragraph.append(...Array.from(element.childNodes));
      element.replaceWith(paragraph);
    } else {
      unwrapElement(element);
    }
    counters.removedElements += 1;
    return;
  }

  const attributes = Array.from(element.attributes);
  attributes.forEach((attribute) => {
    const name = attribute.name.toLowerCase();
    const value = attribute.value;

    if (name.startsWith('on')) {
      element.removeAttribute(attribute.name);
      counters.removedAttributes += 1;
      return;
    }

    if (name === 'style') {
      if (!profileOptions.keepStyles) {
        element.removeAttribute(attribute.name);
        counters.removedAttributes += 1;
        return;
      }

      const nextStyle = sanitizeStyleValue(value);
      if (!nextStyle.value) {
        element.removeAttribute(attribute.name);
        counters.removedAttributes += 1;
        if (nextStyle.changed) counters.normalizedStyles += 1;
        return;
      }

      if (nextStyle.changed || nextStyle.value !== value) {
        element.setAttribute('style', nextStyle.value);
        counters.normalizedStyles += 1;
      }
      return;
    }

    if (name === 'class') {
      if (!profileOptions.keepClasses) {
        element.removeAttribute(attribute.name);
        counters.removedAttributes += 1;
        return;
      }

      const next = sanitizeClassValue(value);
      if (!next) {
        element.removeAttribute(attribute.name);
        counters.removedAttributes += 1;
        return;
      }

      if (next !== value) {
        element.setAttribute('class', next);
        counters.removedAttributes += 1;
      }
      return;
    }

    if (name.startsWith('data-') && !profileOptions.keepDataAttributes) {
      element.removeAttribute(attribute.name);
      counters.removedAttributes += 1;
      return;
    }

    if (name === 'id' || name === 'xmlns' || name.startsWith('xml')) {
      element.removeAttribute(attribute.name);
      counters.removedAttributes += 1;
      return;
    }

    if ((source === 'word' || source === 'google-docs') && (name === 'lang' || name === 'dir')) {
      element.removeAttribute(attribute.name);
      counters.removedAttributes += 1;
      return;
    }

    if (name === 'href' || name === 'src' || name === 'xlink:href') {
      const sanitizedUrl = sanitizeUrl(value);
      if (!sanitizedUrl) {
        element.removeAttribute(attribute.name);
        counters.removedAttributes += 1;
        return;
      }

      if (sanitizedUrl !== value) {
        element.setAttribute(attribute.name, sanitizedUrl);
      }
    }
  });

  if (tag === 'a') {
    const href = element.getAttribute('href');
    if (!href) {
      unwrapElement(element);
      counters.removedElements += 1;
      return;
    }

    const target = element.getAttribute('target');
    if (target === '_blank') {
      element.setAttribute('rel', 'noopener noreferrer');
    }
  }

  if (tag === 'img') {
    const src = element.getAttribute('src');
    if (!src || !sanitizeUrl(src)) {
      counters.removedElements += 1;
      element.remove();
      return;
    }
  }

  if (SEMANTIC_INLINE_TAGS.has(tag) && !element.attributes.length && !element.className && !element.style.cssText) {
    const hasElementChildren = element.children.length > 0;
    const hasText = (element.textContent || '').trim().length > 0;
    if (!hasElementChildren && !hasText) {
      element.remove();
      counters.removedElements += 1;
      return;
    }

    if (!hasElementChildren && hasText) {
      unwrapElement(element);
      counters.removedElements += 1;
    }
  }
}

// A <template> element's content is inert for rendering and script
// execution, but that guarantee does not extend to resource-loading event
// handlers: assigning untrusted HTML straight to template.innerHTML still
// lets the browser fire an <img onerror=...> (or onload, etc.) the instant
// it's parsed, before this function's own attribute-stripping walk ever
// runs - the template is still part of the active document, just unrendered,
// and that's a different guarantee than the fully separate, inactive
// document DOMPurify itself parses into. Strip on*="..." handler attributes
// from the raw string first, so nothing capable of executing ever reaches a
// DOM parse in the first place; the walk below still does the real,
// structural cleanup (tags, non-handler attributes, styles, protocols).
const BLOCK_TAGS = new Set(`${BLOCK_ELEMENTS},thead,tbody,tfoot,colgroup,col,br,hr`.split(','));
const isBlockNode = (node: Node | null): boolean => !!node && BLOCK_TAGS.has(node.nodeName.toLowerCase());

/** Runs of spaces become one, and only the space between blocks goes: `<b>a</b> <i>b</i>` is two words. */
function tidyWhitespace(root: DocumentFragment): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  nodes.forEach((node) => {
    if (node.parentElement?.closest('pre, textarea')) return;
    const { previousSibling, nextSibling, parentNode } = node;
    const inBlock = parentNode !== root && isBlockNode(parentNode);
    if (!node.data.trim() && !node.data.includes('\u00A0') && (isBlockNode(previousSibling) || isBlockNode(nextSibling) || (inBlock && (!previousSibling || !nextSibling)))) node.remove();
    else node.data = node.data.replace(/[ \t\r\n]+/g, ' ');
  });
}

function sanitizeHTML(
  html: string,
  profileOptions: ResolvedSmartPasteProfileOptions,
  source: SmartPasteSource,
  options: ResolvedSmartPasteOptions,
  profile: SmartPasteProfile,
): { html: string; textLength: number; counters: SanitizeCounters } {
  // Parsed in a document of its own: nothing loads or runs while it is read.
  const template = document.createElement('template');
  template.content.append(parseHtmlInert(html));

  const counters: SanitizeCounters = {
    removedElements: 0,
    removedAttributes: 0,
    removedComments: 0,
    normalizedStyles: 0,
  };

  if (options.removeComments) {
    try {
      const walker = document.createTreeWalker(template.content, SHOW_COMMENT_NODE_FILTER, null);
      const comments: Comment[] = [];
      let current = walker.nextNode();
      while (current) {
        comments.push(current as Comment);
        current = walker.nextNode();
      }

      comments.forEach((comment) => {
        comment.remove();
        counters.removedComments += 1;
      });
    } catch {
      // Some non-browser environments may not support comment walkers.
    }
  }

  // `element.isConnected` is always false here: these nodes live in a detached
  // <template>'s content fragment, whose root is a DocumentFragment, not a
  // Document. Checking it made this entire loop a no-op - no element was ever
  // sanitized. `template.content.contains(element)` is what the guard actually
  // needs: it's true for untouched elements and false once an earlier removal
  // (BLOCKED_TAGS, table/img handling) has taken an element out of the tree.
  const elements = Array.from(template.content.querySelectorAll('*')) as HTMLElement[];
  elements.forEach((element) => {
    if (!template.content.contains(element)) return;
    sanitizeHTMLElement(element, profileOptions, source, counters);
  });

  let outputHTML = template.innerHTML;
  if (options.normalizeWhitespace && profile !== 'fidelity') {
    tidyWhitespace(template.content);
    outputHTML = template.innerHTML.trim();
  } else if (options.normalizeWhitespace) {
    outputHTML = outputHTML.trim();
  }

  const textLength = (template.content.textContent || '').trim().length;
  return {
    html: outputHTML,
    textLength,
    counters,
  };
}

function getSelectionRangeInEditor(editor: HTMLElement): Range | null {
  const selection = activeSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  if (!editor.contains(range.commonAncestorContainer)) return null;
  return range;
}

function setSelectionRange(editor: HTMLElement, range: Range): void {
  if (!editor.isConnected) return;
  const selection = activeSelection();
  if (!selection) return;
  selection.removeAllRanges();
  selection.addRange(range);
}

function insertHTMLAtSelection(editor: HTMLElement, html: string): boolean {
  editor.focus({ preventScroll: true });

  try {
    if (document.execCommand('insertHTML', false, html)) {
      return true;
    }
  } catch {
    // Fallback below.
  }

  const range = getSelectionRangeInEditor(editor);
  if (!range) return false;

  range.deleteContents();
  const template = document.createElement('template');
  template.innerHTML = html;
  const fragment = template.content;
  const lastNode = fragment.lastChild;
  range.insertNode(fragment);

  if (lastNode) {
    const next = document.createRange();
    next.setStartAfter(lastNode);
    next.collapse(true);
    setSelectionRange(editor, next);
  }

  return true;
}

function insertTextAtSelection(editor: HTMLElement, text: string): boolean {
  editor.focus({ preventScroll: true });

  try {
    if (document.execCommand('insertText', false, text)) {
      return true;
    }
  } catch {
    // Fallback below.
  }

  const range = getSelectionRangeInEditor(editor);
  if (!range) return false;

  range.deleteContents();
  const node = document.createTextNode(text);
  range.insertNode(node);
  const next = document.createRange();
  next.setStart(node, node.length);
  next.collapse(true);
  setSelectionRange(editor, next);
  return true;
}

function recordDomHistoryTransaction(editor: HTMLElement, beforeHTML: string): void {
  if (beforeHTML === editor.innerHTML) return;

  const executor = (window as any).execEditorCommand || (window as any).executeEditorCommand;
  if (typeof executor !== 'function') return;

  try {
    executor('recordDomTransaction', editor, beforeHTML, editor.innerHTML);
  } catch {
    // History plugin may not be installed.
  }
}

function dispatchEditorInput(editor: HTMLElement): void {
  editor.dispatchEvent(new Event('input', { bubbles: true }));
}

function createReport(
  source: SmartPasteSource,
  profile: SmartPasteProfile,
  inputHtmlLength: number,
  outputHtmlLength: number,
  outputTextLength: number,
  counters: SanitizeCounters,
): SmartPasteReport {
  return {
    source,
    profile,
    inputHtmlLength,
    outputHtmlLength,
    outputTextLength,
    removedElements: counters.removedElements,
    removedAttributes: counters.removedAttributes,
    removedComments: counters.removedComments,
    normalizedStyles: counters.normalizedStyles,
    createdAt: new Date().toISOString(),
  };
}

/** Text of the HTML with its lines, when the clipboard has no text of its own. */
const htmlToText = (html: string): string => {
  const root = parseHtmlInert(html);
  root.querySelectorAll('script, style, template, title').forEach((element) => element.remove());
  return readTextBlocks(root).map((block) => block.text.replace(/\s+/g, ' ').trim()).join('\n');
};

const countElements = (html: string): number => parseHtmlInert(html).querySelectorAll('*').length;

function processClipboardContent(
  html: string,
  plainText: string,
  rtf: string,
  profile: SmartPasteProfile,
  options: ResolvedSmartPasteOptions,
): ProcessedPasteResult {
  const source = detectSource(html, plainText);

  if (profile === 'plain') {
    const fallbackText = plainText || htmlToText(html);
    const output = normalizePlainText(fallbackText, options);
    return {
      mode: 'text',
      value: output,
      report: createReport(
        source,
        profile,
        html.length,
        0,
        output.length,
        {
          removedElements: 0,
          removedAttributes: 0,
          removedComments: 0,
          normalizedStyles: 0,
        },
      ),
    };
  }

  if (!html || html.length > options.maxHtmlLength) {
    const fallbackText = normalizePlainText(plainText || htmlToText(html), options);
    return {
      mode: 'text',
      value: fallbackText,
      report: createReport(
        source,
        profile,
        html.length,
        0,
        fallbackText.length,
        {
          removedElements: 0,
          removedAttributes: 0,
          removedComments: 0,
          normalizedStyles: 0,
        },
      ),
    };
  }

  const profileOptions = options.profileOptions[profile];
  // Word and Google Docs write lists, headings and bold in ways of their own: the paste cleaner turns them into HTML.
  const office = source === 'html' ? null : cleanPaste(
    { html, text: plainText, rtf },
    { keepColors: profileOptions.keepStyles, keepFonts: profileOptions.keepStyles, keepTables: profileOptions.preserveTables },
  );
  const sanitized = sanitizeHTML(office?.html ?? html, office ? { ...profileOptions, keepStyles: true } : profileOptions, source, options, profile);
  if (office) sanitized.counters.removedElements += Math.max(0, countElements(html) - countElements(office.html));

  if (!sanitized.html) {
    const fallbackText = normalizePlainText(plainText || htmlToText(html), options);
    return {
      mode: 'text',
      value: fallbackText,
      report: createReport(source, profile, html.length, 0, fallbackText.length, sanitized.counters),
    };
  }

  return {
    mode: 'html',
    value: sanitized.html,
    report: createReport(
      source,
      profile,
      html.length,
      sanitized.html.length,
      sanitized.textLength,
      sanitized.counters,
    ),
    warnings: office?.warnings,
  };
}

function getProfileLabel(profile: SmartPasteProfile, labels: Required<SmartPasteLabels>): string {
  if (profile === 'balanced') return labels.balancedText;
  if (profile === 'plain') return labels.plainText;
  return labels.fidelityText;
}

function cycleProfile(profile: SmartPasteProfile): SmartPasteProfile {
  if (profile === 'fidelity') return 'balanced';
  if (profile === 'balanced') return 'plain';
  return 'fidelity';
}

function applyPanelLabels(panel: HTMLElement, options: ResolvedSmartPasteOptions): void {
  const profileHeading = panel.querySelector<HTMLElement>('.rte-smart-paste-profile-heading');
  if (profileHeading) profileHeading.textContent = options.labels.profileLabel;
  const profileGroup = panel.querySelector<HTMLElement>('.rte-smart-paste-profile[role="group"]');
  if (profileGroup) profileGroup.setAttribute('aria-label', options.labels.profileLabel);

  const fidelity = panel.querySelector<HTMLButtonElement>('[data-action="set-profile"][data-profile="fidelity"]');
  if (fidelity) fidelity.textContent = options.labels.fidelityText;

  const balanced = panel.querySelector<HTMLButtonElement>('[data-action="set-profile"][data-profile="balanced"]');
  if (balanced) balanced.textContent = options.labels.balancedText;

  const plain = panel.querySelector<HTMLButtonElement>('[data-action="set-profile"][data-profile="plain"]');
  if (plain) plain.textContent = options.labels.plainText;

  const reportTitle = panel.querySelector<HTMLElement>('.rte-smart-paste-report-title');
  if (reportTitle) reportTitle.textContent = options.labels.lastPasteHeading;

  const empty = panel.querySelector<HTMLElement>('.rte-smart-paste-empty');
  if (empty) empty.textContent = options.labels.lastPasteEmptyText;

  const sourceLabel = panel.querySelector<HTMLElement>('[data-key="source-label"]');
  if (sourceLabel) sourceLabel.textContent = options.labels.lastPasteSourceLabel;

  const profileLabel = panel.querySelector<HTMLElement>('[data-key="profile-label"]');
  if (profileLabel) profileLabel.textContent = options.labels.lastPasteProfileLabel;

  const removedLabel = panel.querySelector<HTMLElement>('[data-key="removed-label"]');
  if (removedLabel) removedLabel.textContent = options.labels.lastPasteRemovedLabel;

  const charsLabel = panel.querySelector<HTMLElement>('[data-key="chars-label"]');
  if (charsLabel) charsLabel.textContent = options.labels.lastPasteCharsLabel;

  const shortcut = panel.querySelector<HTMLElement>('.rte-smart-paste-shortcut');
  if (shortcut) {
    shortcut.textContent = options.labels.shortcutText;
    shortcut.hidden = !options.labels.shortcutText;
  }
}

function refreshPanel(editor: HTMLElement): void {
  const panel = panelByEditor.get(editor);
  const options = optionsByEditor.get(editor) || fallbackOptions;
  const state = stateByEditor.get(editor);
  if (!panel || !options || !state) return;

  applyPanelLabels(panel, options);

  setSwitch(
    panel.querySelector<HTMLElement>('[data-action="toggle-enabled"]'),
    state.enabled,
    state.enabled ? options.labels.toggleOnText : options.labels.toggleOffText,
  );

  const help = panel.querySelector<HTMLElement>('.rte-smart-paste-help');
  if (help) help.textContent = PROFILE_HELP[state.profile];

  const profileButtons = Array.from(
    panel.querySelectorAll<HTMLButtonElement>('[data-action="set-profile"][data-profile]'),
  );

  profileButtons.forEach((button) => {
    const profile = normalizeProfile(button.getAttribute('data-profile'));
    const active = profile === state.profile;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  const empty = panel.querySelector<HTMLElement>('.rte-smart-paste-empty');
  const report = panel.querySelector<HTMLElement>('.rte-smart-paste-report');
  const sourceValue = panel.querySelector<HTMLElement>('[data-key="source-value"]');
  const profileValue = panel.querySelector<HTMLElement>('[data-key="profile-value"]');
  const removedValue = panel.querySelector<HTMLElement>('[data-key="removed-value"]');
  const charsValue = panel.querySelector<HTMLElement>('[data-key="chars-value"]');

  if (!state.lastReport) {
    if (empty) empty.hidden = false;
    if (report) report.hidden = true;
    return;
  }

  if (empty) empty.hidden = true;
  if (report) report.hidden = false;

  if (sourceValue) sourceValue.textContent = SOURCE_NAMES[state.lastReport.source];
  if (profileValue) profileValue.textContent = getProfileLabel(state.lastReport.profile, options.labels);
  if (removedValue) {
    const removedTotal =
      state.lastReport.removedElements +
      state.lastReport.removedAttributes +
      state.lastReport.removedComments +
      state.lastReport.normalizedStyles;
    removedValue.textContent = countOf(removedTotal, 'leftover');
  }
  if (charsValue) charsValue.textContent = countOf(state.lastReport.outputTextLength, 'character');
}

function hidePanel(editor: HTMLElement, focusEditor = false): void {
  const panel = panelByEditor.get(editor);
  if (!panel || !isPanelVisible(editor)) return;

  undockPanel(panel);

  if (focusEditor) {
    editor.focus({ preventScroll: true });
  }
}

function ensurePanel(editor: HTMLElement): HTMLElement {
  const existing = panelByEditor.get(editor);
  if (existing) return existing;

  const options = optionsByEditor.get(editor) || fallbackOptions || normalizeOptions();

  const panelId = `rte-smart-paste-panel-${panelSequence++}`;
  const panel = document.createElement('section');
  panel.className = PANEL_CLASS;
  panel.id = panelId;

  panel.innerHTML = `
    <div class="rte-smart-paste-body rte-ui-stack">
      <button type="button" data-action="toggle-enabled"></button>
      <div class="rte-smart-paste-profile rte-ui-field" role="group" aria-label="${escapeHtml(options.labels.profileLabel)}">
        <span class="rte-smart-paste-profile-heading"></span>
        <div class="rte-ui-segments">
          <button type="button" data-action="set-profile" data-profile="fidelity" aria-pressed="false"></button>
          <button type="button" data-action="set-profile" data-profile="balanced" aria-pressed="false"></button>
          <button type="button" data-action="set-profile" data-profile="plain" aria-pressed="false"></button>
        </div>
        <p class="rte-smart-paste-help rte-ui-help" aria-live="polite" style="font-weight: 400;"></p>
      </div>
      <h4 class="rte-smart-paste-report-title rte-ui-heading"></h4>
      <div class="rte-ui-card pad" aria-live="polite">
        <p class="rte-smart-paste-empty"></p>
        <dl class="rte-smart-paste-report rte-ui-stack" style="gap: 6px; margin: 0;" hidden>
          <div class="rte-ui-row" style="justify-content: space-between;"><dt class="rte-ui-meta" data-key="source-label"></dt><dd style="margin: 0;" data-key="source-value"></dd></div>
          <div class="rte-ui-row" style="justify-content: space-between;"><dt class="rte-ui-meta" data-key="profile-label"></dt><dd style="margin: 0;" data-key="profile-value"></dd></div>
          <div class="rte-ui-row" style="justify-content: space-between;"><dt class="rte-ui-meta" data-key="removed-label"></dt><dd style="margin: 0;" data-key="removed-value"></dd></div>
          <div class="rte-ui-row" style="justify-content: space-between;"><dt class="rte-ui-meta" data-key="chars-label"></dt><dd style="margin: 0;" data-key="chars-value"></dd></div>
        </dl>
      </div>
      <p class="rte-smart-paste-shortcut rte-ui-help" hidden></p>
      <div class="rte-smart-paste-live rte-ui-sr" aria-live="polite" aria-atomic="true"></div>
    </div>
  `;

  panel.addEventListener('click', (event) => {
    const target = event.target as HTMLElement | null;
    const actionEl = target?.closest<HTMLElement>('[data-action]');
    if (!actionEl) return;

    const action = actionEl.getAttribute('data-action');
    if (!action) return;

    if (action === 'toggle-enabled') {
      const state = ensureEditorState(editor, optionsByEditor.get(editor) || options);
      state.enabled = !state.enabled;
      setCommandButtonActiveState(editor, 'toggleSmartPasteEnabled', state.enabled);
      refreshPanel(editor);
      setPanelLiveMessage(panel, state.enabled ? options.labels.enabledText : options.labels.disabledText);
      return;
    }

    if (action === 'set-profile') {
      const state = ensureEditorState(editor, optionsByEditor.get(editor) || options);
      state.profile = normalizeProfile(actionEl.getAttribute('data-profile'));
      refreshPanel(editor);
      setPanelLiveMessage(panel, `${options.labels.profileLabel}: ${getProfileLabel(state.profile, options.labels)}`);
    }
  });

  panel.addEventListener('keydown', (event) => {

    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;

    const focusable = Array.from(
      panel.querySelectorAll<HTMLButtonElement>('[data-action="set-profile"][data-profile]'),
    );
    if (focusable.length === 0) return;

    const currentIndex = focusable.findIndex((button) => button === document.activeElement);
    if (currentIndex < 0) return;

    const delta = event.key === 'ArrowRight' ? 1 : -1;
    const nextIndex = (currentIndex + delta + focusable.length) % focusable.length;
    event.preventDefault();
    focusable[nextIndex].focus();
  });

  panelByEditor.set(editor, panel);
  panelVisibleByEditor.set(editor, false);

  refreshPanel(editor);
  return panel;
}

function showPanel(editor: HTMLElement): void {
  const panel = ensurePanel(editor);

  const { labels } = optionsByEditor.get(editor) || fallbackOptions || normalizeOptions();
  dockPanel({
    editor,
    panel,
    title: labels.panelTitle,
    closeLabel: `${labels.closeText} ${labels.panelTitle}`,
    onHidden: () => {
      panelVisibleByEditor.set(editor, false);
      setCommandButtonActiveState(editor, 'toggleSmartPastePanel', false);
    },
  });
  panelVisibleByEditor.set(editor, true);
  setCommandButtonActiveState(editor, 'toggleSmartPastePanel', true);

  const firstButton = panel.querySelector<HTMLButtonElement>('[data-action="toggle-enabled"]');
  firstButton?.focus();
}

function togglePanel(editor: HTMLElement, explicit?: boolean): boolean {
  const currentlyVisible = isPanelVisible(editor);
  const nextVisible = typeof explicit === 'boolean' ? explicit : !currentlyVisible;

  if (nextVisible) {
    showPanel(editor);
  } else {
    hidePanel(editor, false);
  }

  return true;
}

function getRuntimeStateSnapshot(state: SmartPasteRuntimeState): SmartPasteRuntimeState {
  return {
    enabled: state.enabled,
    profile: state.profile,
    lastReport: state.lastReport ? { ...state.lastReport } : null,
  };
}

function executeSmartPaste(editor: HTMLElement, event: ClipboardEvent): boolean {
  const options = optionsByEditor.get(editor) || fallbackOptions;
  if (!options) return false;

  const state = ensureEditorState(editor, options);
  if (!state.enabled || isEditorReadonly(editor)) {
    const panel = panelByEditor.get(editor);
    if (panel && isEditorReadonly(editor)) {
      setPanelLiveMessage(panel, options.labels.readonlyMessage);
    }
    return false;
  }

  const clipboard = event.clipboardData;
  if (!clipboard) return false;

  const html = clipboard.getData('text/html') || '';
  const text = clipboard.getData('text/plain') || '';
  if (!html && !text) return false;

  const result = processClipboardContent(html, text, clipboard.getData('text/rtf') || '', state.profile, options);
  if (!result.value) return false;

  const beforeHTML = editor.innerHTML;
  const applied = result.mode === 'html' ? insertHTMLAtSelection(editor, result.value) : insertTextAtSelection(editor, result.value);
  if (!applied) return false;

  result.warnings?.forEach((warning) => notify(warning, 'info'));

  state.lastReport = { ...result.report };
  stateByEditor.set(editor, state);

  recordDomHistoryTransaction(editor, beforeHTML);
  dispatchEditorInput(editor);

  editor.dispatchEvent(
    new CustomEvent('editora:smart-paste', {
      bubbles: true,
      detail: getRuntimeStateSnapshot(state),
    }),
  );

  refreshPanel(editor);
  const panel = panelByEditor.get(editor);
  if (panel) {
    const removedTotal =
      result.report.removedElements +
      result.report.removedAttributes +
      result.report.removedComments +
      result.report.normalizedStyles;
    setPanelLiveMessage(
      panel,
      `${options.labels.panelTitle}: ${getProfileLabel(state.profile, options.labels)}. ${options.labels.lastPasteRemovedLabel}: ${removedTotal}.`,
    );
  }

  return true;
}

function handlePasteFactory(editor: HTMLElement): (event: ClipboardEvent) => void {
  return (event: ClipboardEvent): void => {
    if (event.defaultPrevented || (event as any)[SMART_PASTE_HANDLED_KEY] === true) return;

    lastActiveEditor = editor;
    const handled = executeSmartPaste(editor, event);
    if (!handled) return;

    (event as any)[SMART_PASTE_HANDLED_KEY] = true;
    event.preventDefault();
    if (typeof event.stopImmediatePropagation === 'function') {
      event.stopImmediatePropagation();
    } else {
      event.stopPropagation();
    }
  };
}

function attachEditorPasteHandler(editor: HTMLElement): void {
  if (pasteHandlerByEditor.has(editor)) return;

  const handler = handlePasteFactory(editor);
  editor.addEventListener('paste', handler as EventListener, true);
  pasteHandlerByEditor.set(editor, handler);
}

function updateToolbarState(editor: HTMLElement): void {
  const state = stateByEditor.get(editor);
  setCommandButtonActiveState(editor, 'toggleSmartPastePanel', isPanelVisible(editor));
  setCommandButtonActiveState(editor, 'toggleSmartPasteEnabled', state?.enabled === true);
}

function getKeyboardEventKey(event: KeyboardEvent): string {
  return typeof event.key === 'string' ? event.key.toLowerCase() : '';
}

// Mod+Alt+Shift+V opens the panel (S is Insert Special Character's). Cycle Profile and On/Off are in the panel and
// the toolbar: their keys clashed with the translation workflow's and the document schema's.
function isTogglePanelShortcut(event: KeyboardEvent): boolean {
  const key = getKeyboardEventKey(event);
  return (event.metaKey || event.ctrlKey) && event.altKey && event.shiftKey && key === 'v';
}

function bindGlobalHandlers(options: ResolvedSmartPasteOptions): void {
  fallbackOptions = options;

  if (!globalFocusInHandler) {
    globalFocusInHandler = (event: FocusEvent) => {
      pruneDisconnectedEditors();

      const target = event.target as HTMLElement | null;
      const editor = target?.closest(EDITOR_CONTENT_SELECTOR) as HTMLElement | null;
      if (!editor) return;
      if (!optionsByEditor.owns(editor)) return;

      const resolved = optionsByEditor.get(editor) || options;
      ensureEditorState(editor, resolved);
      optionsByEditor.set(editor, resolved);
      lastActiveEditor = editor;

      updateToolbarState(editor);

      const panel = panelByEditor.get(editor);
      if (panel) {
        refreshPanel(editor);
      }
    };

    document.addEventListener('focusin', globalFocusInHandler, true);
  }

  if (!globalKeydownHandler) {
    globalKeydownHandler = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;

      const target = event.target as HTMLElement | null;
      if (target?.closest(`.${PANEL_CLASS} input, .${PANEL_CLASS} textarea, .${PANEL_CLASS} select`)) return;

      const editor = resolveEditorFromKeyboardEvent(event);
      if (!editor) return;
      if (!optionsByEditor.owns(editor)) return;

      const resolved = optionsByEditor.get(editor) || fallbackOptions || options;
      ensureEditorState(editor, resolved);
      optionsByEditor.set(editor, resolved);
      lastActiveEditor = editor;

      if (event.key === 'Escape' && isPanelVisible(editor)) {
        event.preventDefault();
        hidePanel(editor, true);
        return;
      }

      if (isTogglePanelShortcut(event)) {
        event.preventDefault();
        event.stopPropagation();
        togglePanel(editor);
      }
    };

    document.addEventListener('keydown', globalKeydownHandler, true);
  }

  if (!globalMutationObserver && typeof MutationObserver !== 'undefined' && document.body) {
    globalMutationObserver = new MutationObserver((records) => {
      if (!mutationTouchesEditorRemoval(records)) return;
      pruneDisconnectedEditors();
    });

    globalMutationObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });
  }
}

function unbindGlobalHandlers(): void {
  if (globalFocusInHandler) {
    document.removeEventListener('focusin', globalFocusInHandler, true);
    globalFocusInHandler = null;
  }

  if (globalKeydownHandler) {
    document.removeEventListener('keydown', globalKeydownHandler, true);
    globalKeydownHandler = null;
  }

  if (globalMutationObserver) {
    globalMutationObserver.disconnect();
    globalMutationObserver = null;
  }

  panelByEditor.forEach((panel) => undockPanel(panel));
  panelByEditor.clear();

  trackedEditors.forEach((editor) => detachEditorPasteHandler(editor));
  trackedEditors.clear();

  fallbackOptions = null;
  lastActiveEditor = null;
}

function ensureStylesInjected(): void {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;

  const style = createStyleElement();
  style.id = STYLE_ID;
  style.textContent = `
    .rte-toolbar-group-items.${TOOLBAR_GROUP_CLASS},
    .editora-toolbar-group-items.${TOOLBAR_GROUP_CLASS},
    .rte-toolbar-group-items.${LEGACY_TOOLBAR_GROUP_CLASS},
    .editora-toolbar-group-items.${LEGACY_TOOLBAR_GROUP_CLASS} {
      display: flex;
      border: 1px solid #ccc;
      border-radius: 3px;
      background: #fff;
    }

    .rte-toolbar-group-items.${TOOLBAR_GROUP_CLASS} .rte-toolbar-button,
    .editora-toolbar-group-items.${TOOLBAR_GROUP_CLASS} .editora-toolbar-button,
    .rte-toolbar-group-items.${LEGACY_TOOLBAR_GROUP_CLASS} .rte-toolbar-button,
    .editora-toolbar-group-items.${LEGACY_TOOLBAR_GROUP_CLASS} .editora-toolbar-button {
      border: none;
      border-right: 1px solid #ccc;
      border-radius: 0;
    }

    .rte-toolbar-group-items.${TOOLBAR_GROUP_CLASS} .rte-toolbar-item:last-child .rte-toolbar-button,
    .editora-toolbar-group-items.${TOOLBAR_GROUP_CLASS} .editora-toolbar-item:last-child .editora-toolbar-button,
    .rte-toolbar-group-items.${LEGACY_TOOLBAR_GROUP_CLASS} .rte-toolbar-item:last-child .rte-toolbar-button,
    .editora-toolbar-group-items.${LEGACY_TOOLBAR_GROUP_CLASS} .editora-toolbar-item:last-child .editora-toolbar-button {
      border-right: none;
    }

    .rte-toolbar-button[data-command="toggleSmartPasteEnabled"].active,
    .editora-toolbar-button[data-command="toggleSmartPasteEnabled"].active {
      background-color: #ccc;
    }

    ${DARK_THEME_SELECTOR} .rte-toolbar-group-items.${TOOLBAR_GROUP_CLASS},
    ${DARK_THEME_SELECTOR} .editora-toolbar-group-items.${TOOLBAR_GROUP_CLASS},
    ${DARK_THEME_SELECTOR} .rte-toolbar-group-items.${LEGACY_TOOLBAR_GROUP_CLASS},
    ${DARK_THEME_SELECTOR} .editora-toolbar-group-items.${LEGACY_TOOLBAR_GROUP_CLASS} {
      border-color: var(--editora-page-field-border, #566275);
    }

    ${DARK_THEME_SELECTOR} .rte-toolbar-group-items.${TOOLBAR_GROUP_CLASS} .rte-toolbar-button svg,
    ${DARK_THEME_SELECTOR} .editora-toolbar-group-items.${TOOLBAR_GROUP_CLASS} .editora-toolbar-button svg,
    ${DARK_THEME_SELECTOR} .rte-toolbar-group-items.${LEGACY_TOOLBAR_GROUP_CLASS} .rte-toolbar-button svg,
    ${DARK_THEME_SELECTOR} .editora-toolbar-group-items.${LEGACY_TOOLBAR_GROUP_CLASS} .editora-toolbar-button svg {
      fill: none;
    }

    ${DARK_THEME_SELECTOR} .rte-toolbar-group-items.${TOOLBAR_GROUP_CLASS} .rte-toolbar-button,
    ${DARK_THEME_SELECTOR} .editora-toolbar-group-items.${TOOLBAR_GROUP_CLASS} .editora-toolbar-button
    {
      border-color: #566275;
    }
  `;

  document.head.appendChild(style);
}

export const SmartPastePlugin = (rawOptions: SmartPastePluginOptions = {}): Plugin => {
  const options = normalizeOptions(rawOptions);
  const instanceEditors = new Set<HTMLElement>();

  ensureStylesInjected();

  const plugin: Plugin = {
    name: 'smartPaste',

    toolbar: [
      {
        id: 'smartPasteGroup',
        label: 'Smart Paste',
        type: 'group',
        command: 'smartPaste',
        items: [
          {
            id: 'smartPaste',
            label: 'Smart Paste',
            command: 'toggleSmartPastePanel',
            shortcut: 'Mod-Alt-Shift-v',
            icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" focusable="false" aria-hidden="true"><path d="M8.5 4.5h7l3 3V18a2.5 2.5 0 0 1-2.5 2.5h-7A2.5 2.5 0 0 1 6.5 18V7a2.5 2.5 0 0 1 2-2.45Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M15.5 4.5V8h3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M9.3 12h5.4M9.3 15h5.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
          },
          {
            id: 'smartPasteProfile',
            label: 'Next Smart Paste Setting',
            command: 'cycleSmartPasteProfile',
            icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" focusable="false" aria-hidden="true"><path d="M4.5 7.5h10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="17.5" cy="7.5" r="2" stroke="currentColor" stroke-width="1.6"/><path d="M4.5 12h5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="12.5" cy="12" r="2" stroke="currentColor" stroke-width="1.6"/><path d="M4.5 16.5h12" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="9.5" cy="16.5" r="2" stroke="currentColor" stroke-width="1.6"/></svg>',
          },
          {
            id: 'smartPasteToggle',
            label: 'Clean Up Pasted Content',
            command: 'toggleSmartPasteEnabled',
            icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" focusable="false" aria-hidden="true"><rect x="3.5" y="8" width="17" height="8" rx="4" stroke="currentColor" stroke-width="1.6"/><circle cx="8" cy="12" r="2.6" fill="currentColor"/><path d="M14.5 12h3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
          },
        ],
      },
    ],

    commands: {
      smartPaste: (_value?: unknown, context?: { editorElement?: unknown; contentElement?: unknown }) => {
        const editor = resolveEditorFromContext(context, false, false);
        if (!editor) return false;

        const resolved = optionsByEditor.get(editor) || options;
        ensureEditorState(editor, resolved);
        optionsByEditor.set(editor, resolved);

        lastActiveEditor = editor;
        showPanel(editor);
        return true;
      },

      toggleSmartPastePanel: (
        value?: boolean,
        context?: { editorElement?: unknown; contentElement?: unknown },
      ) => {
        const editor = resolveEditorFromContext(context, false, false);
        if (!editor) return false;

        const resolved = optionsByEditor.get(editor) || options;
        ensureEditorState(editor, resolved);
        optionsByEditor.set(editor, resolved);

        lastActiveEditor = editor;
        return togglePanel(editor, typeof value === 'boolean' ? value : undefined);
      },

      cycleSmartPasteProfile: (_value?: unknown, context?: { editorElement?: unknown; contentElement?: unknown }) => {
        const editor = resolveEditorFromContext(context, false, false);
        if (!editor) return false;

        const resolved = optionsByEditor.get(editor) || options;
        const state = ensureEditorState(editor, resolved);
        optionsByEditor.set(editor, resolved);

        state.profile = cycleProfile(state.profile);
        refreshPanel(editor);
        return true;
      },

      setSmartPasteProfile: (value?: SmartPasteProfile, context?: { editorElement?: unknown; contentElement?: unknown }) => {
        const editor = resolveEditorFromContext(context, false, false);
        if (!editor) return false;

        const resolved = optionsByEditor.get(editor) || options;
        const state = ensureEditorState(editor, resolved);
        optionsByEditor.set(editor, resolved);

        state.profile = normalizeProfile(value);
        refreshPanel(editor);
        return true;
      },

      toggleSmartPasteEnabled: (
        value?: boolean,
        context?: { editorElement?: unknown; contentElement?: unknown },
      ) => {
        const editor = resolveEditorFromContext(context, false, false);
        if (!editor) return false;

        const resolved = optionsByEditor.get(editor) || options;
        const state = ensureEditorState(editor, resolved);
        optionsByEditor.set(editor, resolved);

        state.enabled = typeof value === 'boolean' ? value : !state.enabled;
        updateToolbarState(editor);
        refreshPanel(editor);
        return true;
      },

      setSmartPasteOptions: (
        value?: Partial<SmartPastePluginOptions>,
        context?: { editorElement?: unknown; contentElement?: unknown },
      ) => {
        const editor = resolveEditorFromContext(context, false, false);
        if (!editor || !value || typeof value !== 'object') return false;

        const current = optionsByEditor.get(editor) || options;
        const currentRaw = toRawOptions(current);

        const merged = normalizeOptions({
          ...currentRaw,
          ...value,
          labels: {
            ...current.labels,
            ...(value.labels || {}),
          },
          profileOptions: {
            ...currentRaw.profileOptions,
            ...(value.profileOptions || {}),
            fidelity: {
              ...(currentRaw.profileOptions?.fidelity || {}),
              ...(value.profileOptions?.fidelity || {}),
            },
            balanced: {
              ...(currentRaw.profileOptions?.balanced || {}),
              ...(value.profileOptions?.balanced || {}),
            },
            plain: {
              ...(currentRaw.profileOptions?.plain || {}),
              ...(value.profileOptions?.plain || {}),
            },
          },
          normalizeText: value.normalizeText || current.normalizeText,
        });

        optionsByEditor.set(editor, merged);
        const state = ensureEditorState(editor, merged);
        if (typeof value.enabled === 'boolean') {
          state.enabled = value.enabled;
        }
        if (value.defaultProfile) {
          state.profile = normalizeProfile(value.defaultProfile);
        }

        refreshPanel(editor);
        updateToolbarState(editor);
        return true;
      },

      getSmartPasteState: (
        value?: ((state: SmartPasteRuntimeState) => void) | unknown,
        context?: { editorElement?: unknown; contentElement?: unknown },
      ) => {
        const editor = resolveEditorFromContext(context, false, false);
        if (!editor) return false;

        const resolved = optionsByEditor.get(editor) || options;
        const state = ensureEditorState(editor, resolved);
        const snapshot = getRuntimeStateSnapshot(state);

        if (typeof value === 'function') {
          try {
            (value as (state: SmartPasteRuntimeState) => void)(snapshot);
          } catch {
            // Ignore callback errors.
          }
        }

        (editor as any).__smartPasteState = snapshot;
        editor.dispatchEvent(
          new CustomEvent('editora:smart-paste-state', {
            bubbles: true,
            detail: snapshot,
          }),
        );

        return true;
      },
    },

    keymap: {
      'Mod-Alt-Shift-v': 'toggleSmartPastePanel',
    },

    init: function init(this: any, context?: { editorElement?: HTMLElement }) {
      pluginInstanceCount += 1;

      const runtimeConfig =
        this && typeof this.__pluginConfig === 'object'
          ? normalizeOptions({ ...toRawOptions(options), ...(this.__pluginConfig as SmartPastePluginOptions) })
          : options;

      if (this && typeof this === 'object') optionsByEditor.register(this, runtimeConfig);
      bindGlobalHandlers(runtimeConfig);

      // The editor may not have built its text area yet: its options are found through the plugin then.
      const editor = initEditor(context, EDITOR_CONTENT_SELECTOR);

      if (!editor) return;

      lastActiveEditor = editor;
      instanceEditors.add(editor);
      const state = ensureEditorState(editor, runtimeConfig);
      state.enabled = runtimeConfig.enabled;
      state.profile = runtimeConfig.defaultProfile;
      optionsByEditor.set(editor, runtimeConfig);
      updateToolbarState(editor);
    },

    destroy: () => {
      instanceEditors.forEach((editor) => cleanupEditorState(editor));
      instanceEditors.clear();

      pluginInstanceCount = Math.max(0, pluginInstanceCount - 1);
      if (pluginInstanceCount > 0) return;

      // Editors that were found by their focus.
      Array.from(trackedEditors).forEach((editor) => cleanupEditorState(editor));
      unbindGlobalHandlers();
    },
  };
  return optionsByEditor.register(plugin, options);
};
