import type { Plugin } from '@editora/core';
import { EditorOptions, initEditor, soleEditor } from '../../shared/editorPlugins';
import { whilePageLives } from '../../shared/whilePageLives';
import { detectPII, isValidIban, redactDetections, type Detection, type PIILocation, type PIIRegexDescriptor } from './detect';
import { keepPanelFocus } from '../../shared/dialogHelpers';
import { dockPanel, revealFromPanel, undockPanel } from '../../shared/panelDock';
import { countOf, setSwitch, UI_ICONS } from '../../shared/uiKit';
import { createStyleElement } from '../../shared/injectedStyles';
import { activeSelection } from '../../shared/shadowSelection';

const EDITOR_CONTENT_SELECTOR = '.rte-content, .editora-content';
const EDITOR_HOST_SELECTOR = '[data-editora-editor], .rte-editor, .editora-editor, editora-editor';
const COMMAND_EDITOR_CONTEXT_KEY = '__editoraCommandEditorRoot';
const STYLE_ID = 'rte-pii-redaction-styles';
const PANEL_CLASS = 'rte-pii-redaction-panel';
const TOOLBAR_GROUP_CLASS = 'pii-redaction';
const LEGACY_TOOLBAR_GROUP_CLASS = 'piiRedaction';
const DARK_THEME_SELECTOR = ':is([data-theme="dark"], .dark, .editora-theme-dark, .rte-theme-dark)';

export type PIIRedactionType = 'email' | 'phone' | 'ssn' | 'credit-card' | 'ipv4' | 'api-key' | 'jwt' | 'iban';
export type PIIRedactionSeverity = 'high' | 'medium' | 'low';
export type PIIRedactionMode = 'token' | 'mask';

export interface PIIFinding {
  id: string;
  type: PIIRedactionType;
  severity: PIIRedactionSeverity;
  match: string;
  masked: string;
  occurrence: number;
  excerpt?: string;
  suggestion?: string;
  /** `text` is what people read; the others leave with the document although nobody sees them. */
  location: PIILocation;
}

export interface PIIRedactionStats {
  total: number;
  high: number;
  medium: number;
  low: number;
  redactedCount: number;
  byType: Record<PIIRedactionType, number>;
}

export interface PIIRedactionLabels {
  panelTitle?: string;
  /** @deprecated The panel is named by `panelTitle`. */
  panelAriaLabel?: string;
  scanText?: string;
  redactAllText?: string;
  redactText?: string;
  locateText?: string;
  realtimeOnText?: string;
  realtimeOffText?: string;
  closeText?: string;
  noFindingsText?: string;
  summaryPrefix?: string;
  shortcutText?: string;
  readonlyRedactionText?: string;
  /** @deprecated The panel no longer shows this text. */
  matchLabel?: string;
  maskedLabel?: string;
  excerptLabel?: string;
  /** What the panel says about what it can and cannot find. */
  limitsText?: string;
  linkLocationText?: string;
  descriptionLocationText?: string;
  attributeLocationText?: string;
}

export interface PIIRedactionDetectorConfig {
  enabled?: boolean;
  severity?: PIIRedactionSeverity;
  pattern?: RegExp;
}

export interface PIIRedactionPluginOptions {
  enableRealtime?: boolean;
  debounceMs?: number;
  maxFindings?: number;
  maskChar?: string;
  revealStart?: number;
  revealEnd?: number;
  redactionMode?: PIIRedactionMode;
  redactionToken?: string;
  detectors?: Partial<Record<PIIRedactionType, boolean | PIIRedactionDetectorConfig>>;
  labels?: PIIRedactionLabels;
  normalizeText?: (value: string) => string;
  skipInCodeBlocks?: boolean;
}

interface ResolvedPIIRedactionOptions {
  enableRealtime: boolean;
  debounceMs: number;
  maxFindings: number;
  maskChar: string;
  revealStart: number;
  revealEnd: number;
  redactionMode: PIIRedactionMode;
  redactionToken: string;
  skipInCodeBlocks: boolean;
  labels: Required<PIIRedactionLabels>;
  normalizeText: (value: string) => string;
  detectors: PIIRegexDescriptor[];
  detectorSignature: string;
}

const PII_TYPE_ORDER: PIIRedactionType[] = [
  'email',
  'phone',
  'ssn',
  'credit-card',
  'iban',
  'ipv4',
  'api-key',
  'jwt',
];

const defaultLabels: Required<PIIRedactionLabels> = {
  panelTitle: 'Personal data',
  panelAriaLabel: 'Personal data panel',
  scanText: 'Check again',
  redactAllText: 'Redact all',
  redactText: 'Redact',
  locateText: 'Show in the text',
  realtimeOnText: 'Check while typing',
  realtimeOffText: 'Check while typing',
  closeText: 'Close',
  noFindingsText: 'No personal data found by pattern.',
  summaryPrefix: '',
  shortcutText: '',
  readonlyRedactionText: 'The document is read-only, so nothing can be redacted.',
  matchLabel: 'Found',
  maskedLabel: 'Becomes',
  excerptLabel: 'In',
  limitsText:
    'Finds emails, phone numbers, card numbers, IBANs, US Social Security numbers, IPv4 addresses, API keys and tokens by their pattern. Names, street addresses and other personal details have no pattern: read the text yourself before you share it.',
  linkLocationText: 'In a link address',
  descriptionLocationText: 'In a description or tooltip',
  attributeLocationText: 'In hidden data of the document',
};

const defaultDetectors: Record<PIIRedactionType, Omit<PIIRegexDescriptor, 'type' | 'enabled'>> = {
  email: {
    label: 'Email',
    severity: 'medium',
    pattern: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
  },
  phone: {
    label: 'Phone',
    severity: 'medium',
    pattern: /(?:\+\d{1,3}[\s.-]?(?:\(?\d{1,4}\)?[\s.-]?){1,5}\d{2,4}|(?:\b1[\s.-]?)?(?:\(\d{3}\)|\b\d{3})[\s.-]?\d{3}[\s.-]?\d{4})(?!\d)/g,
    validator: (match) => /^\D*(\d\D*){8,15}$/.test(match),
  },
  ssn: {
    label: 'SSN',
    severity: 'high',
    pattern: /\b\d{3}-\d{2}-\d{4}\b/g,
  },
  'credit-card': {
    label: 'Credit Card',
    severity: 'high',
    pattern: /\b(?:\d[ -]*?){13,19}\b/g,
    validator: (match) => isValidCardNumber(match),
  },
  iban: {
    label: 'IBAN',
    severity: 'high',
    pattern: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{2,4}){3,8}\b/g,
    validator: isValidIban,
  },
  ipv4: {
    label: 'IPv4',
    severity: 'low',
    pattern: /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g,
  },
  'api-key': {
    label: 'API Key',
    severity: 'high',
    pattern: /\b(?:sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z\-_]{35}|ghp_[A-Za-z0-9]{36}|xox[baprs]-[A-Za-z0-9-]{10,})\b/g,
  },
  jwt: {
    label: 'JWT',
    severity: 'high',
    pattern: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
  },
};

const optionsByEditor = new EditorOptions<ResolvedPIIRedactionOptions>();
const findingsByEditor = new WeakMap<HTMLElement, PIIFinding[]>();
const statsByEditor = new WeakMap<HTMLElement, PIIRedactionStats>();
const realtimeEnabledByEditor = new WeakMap<HTMLElement, boolean>();
const debounceTimerByEditor = new WeakMap<HTMLElement, number>();
const snapshotByEditor = new WeakMap<HTMLElement, string>();
const scanVersionByEditor = new WeakMap<HTMLElement, number>();
const panelByEditor = new Map<HTMLElement, HTMLElement>();
const panelVisibleByEditor = new WeakMap<HTMLElement, boolean>();
const trackedEditors = new Set<HTMLElement>();
const activeDebounceTimers = new Set<number>();

let pluginInstanceCount = 0;
let panelSequence = 0;
let findingSequence = 0;
let fallbackOptions: ResolvedPIIRedactionOptions | null = null;
let lastActiveEditor: HTMLElement | null = null;

let globalFocusInHandler: ((event: FocusEvent) => void) | null = null;
let globalInputHandler: ((event: Event) => void) | null = null;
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
  return value.replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim();
}

function ensureGlobalRegex(pattern: RegExp): RegExp {
  const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`;
  return new RegExp(pattern.source, flags);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function normalizeSeverity(value: unknown, fallback: PIIRedactionSeverity): PIIRedactionSeverity {
  if (value === 'high' || value === 'medium' || value === 'low') return value;
  return fallback;
}

function sanitizeMaskChar(raw: string | undefined): string {
  const candidate = (raw || '*').slice(0, 1) || '*';
  // Keep mask mode idempotent by disallowing chars that can still satisfy core detector patterns.
  if (/[A-Za-z0-9._%+\-\s]/.test(candidate)) return '*';
  return candidate;
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function isValidCardNumber(value: string): boolean {
  const digits = value.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) return false;

  let sum = 0;
  let shouldDouble = false;

  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let digit = Number(digits[index]);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }

  return sum % 10 === 0;
}

function normalizeDetector(
  type: PIIRedactionType,
  value: boolean | PIIRedactionDetectorConfig | undefined,
): PIIRegexDescriptor {
  const fallback = defaultDetectors[type];

  if (typeof value === 'boolean') {
    return {
      type,
      label: fallback.label,
      severity: fallback.severity,
      enabled: value,
      pattern: ensureGlobalRegex(fallback.pattern),
      validator: fallback.validator,
    };
  }

  if (!value) {
    return {
      type,
      label: fallback.label,
      severity: fallback.severity,
      enabled: true,
      pattern: ensureGlobalRegex(fallback.pattern),
      validator: fallback.validator,
    };
  }

  const normalizedPattern = value.pattern instanceof RegExp ? ensureGlobalRegex(value.pattern) : ensureGlobalRegex(fallback.pattern);

  return {
    type,
    label: fallback.label,
    severity: normalizeSeverity(value.severity, fallback.severity),
    enabled: value.enabled !== false,
    pattern: normalizedPattern,
    validator: fallback.validator,
  };
}

function normalizeOptions(raw: PIIRedactionPluginOptions = {}): ResolvedPIIRedactionOptions {
  const detectors = PII_TYPE_ORDER.map((type) => normalizeDetector(type, raw.detectors?.[type]));
  const detectorSignature = detectors
    .map((detector) => `${detector.type}:${detector.enabled ? '1' : '0'}:${detector.severity}:${detector.pattern.source}:${detector.pattern.flags}`)
    .join('|');

  return {
    enableRealtime: raw.enableRealtime !== false,
    debounceMs: clamp(Number(raw.debounceMs ?? 220), 60, 3000),
    maxFindings: clamp(Number(raw.maxFindings ?? 140), 1, 500),
    maskChar: sanitizeMaskChar(raw.maskChar),
    revealStart: clamp(Number(raw.revealStart ?? 2), 0, 12),
    revealEnd: clamp(Number(raw.revealEnd ?? 2), 0, 12),
    redactionMode: raw.redactionMode === 'mask' ? 'mask' : 'token',
    redactionToken: (raw.redactionToken || 'REDACTED').trim() || 'REDACTED',
    skipInCodeBlocks: raw.skipInCodeBlocks === true,
    labels: {
      ...defaultLabels,
      ...(raw.labels || {}),
    },
    normalizeText: raw.normalizeText || defaultNormalizeText,
    detectors,
    detectorSignature,
  };
}

function toRawOptions(options: ResolvedPIIRedactionOptions): PIIRedactionPluginOptions {
  const detectors: Partial<Record<PIIRedactionType, PIIRedactionDetectorConfig>> = {};
  options.detectors.forEach((detector) => {
    detectors[detector.type] = {
      enabled: detector.enabled,
      severity: detector.severity,
      pattern: detector.pattern,
    };
  });

  return {
    enableRealtime: options.enableRealtime,
    debounceMs: options.debounceMs,
    maxFindings: options.maxFindings,
    maskChar: options.maskChar,
    revealStart: options.revealStart,
    revealEnd: options.revealEnd,
    redactionMode: options.redactionMode,
    redactionToken: options.redactionToken,
    skipInCodeBlocks: options.skipInCodeBlocks,
    labels: { ...options.labels },
    normalizeText: options.normalizeText,
    detectors,
  };
}

function resolveEditorRoot(editor: HTMLElement): HTMLElement {
  const root = editor.closest(EDITOR_HOST_SELECTOR);
  return (root as HTMLElement) || editor;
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

  const contentFromHost = resolveContentFromHost(explicitContext);
  if (contentFromHost) return contentFromHost;

  const host = explicitContext.closest(EDITOR_HOST_SELECTOR);
  if (host) {
    const content = resolveContentFromHost(host);
    if (content) return content;
  }

  const nearestEditable = explicitContext.closest(EDITOR_CONTENT_SELECTOR);
  return nearestEditable instanceof HTMLElement ? nearestEditable : null;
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

function getElementFromNode(node: Node | null): HTMLElement | null {
  if (!node) return null;
  return node.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : node.parentElement;
}

function clearDebounceTimer(editor: HTMLElement): void {
  const existing = debounceTimerByEditor.get(editor);
  if (typeof existing !== 'number') return;

  window.clearTimeout(existing);
  activeDebounceTimers.delete(existing);
  debounceTimerByEditor.delete(editor);
}

function isEditorReadonly(editor: HTMLElement): boolean {
  return editor.getAttribute('contenteditable') === 'false' || editor.getAttribute('data-readonly') === 'true';
}

function createEmptyStats(redactedCount = 0): PIIRedactionStats {
  return {
    total: 0,
    high: 0,
    medium: 0,
    low: 0,
    redactedCount,
    byType: {
      email: 0,
      phone: 0,
      ssn: 0,
      'credit-card': 0,
      ipv4: 0,
      'api-key': 0,
      jwt: 0,
      iban: 0,
    },
  };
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

function resolveEditorFromContext(
  context?: { editorElement?: unknown; contentElement?: unknown },
  allowFirstMatch = true,
): HTMLElement | null {
  pruneDisconnectedEditors();

  if (context?.contentElement instanceof HTMLElement) return context.contentElement;

  if (context?.editorElement instanceof HTMLElement) {
    const host = context.editorElement;
    const content = resolveContentFromHost(host);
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

  if (lastActiveEditor && lastActiveEditor.isConnected) return lastActiveEditor;
  if (lastActiveEditor && !lastActiveEditor.isConnected) lastActiveEditor = null;

  if (!allowFirstMatch) return null;
  return soleEditor(EDITOR_CONTENT_SELECTOR);
}

function cleanupEditorState(editor: HTMLElement): void {
  clearDebounceTimer(editor);
  panelByEditor.get(editor)?.remove();
  panelByEditor.delete(editor);
  panelVisibleByEditor.delete(editor);
  optionsByEditor.delete(editor);
  findingsByEditor.delete(editor);
  statsByEditor.delete(editor);
  realtimeEnabledByEditor.delete(editor);
  snapshotByEditor.delete(editor);
  scanVersionByEditor.delete(editor);
  trackedEditors.delete(editor);

  if (lastActiveEditor === editor) {
    lastActiveEditor = null;
  }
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

function ensureEditorState(editor: HTMLElement, options: ResolvedPIIRedactionOptions): void {
  if (!optionsByEditor.has(editor)) optionsByEditor.set(editor, options);
  if (!findingsByEditor.has(editor)) findingsByEditor.set(editor, []);
  if (!statsByEditor.has(editor)) statsByEditor.set(editor, createEmptyStats(0));
  if (!realtimeEnabledByEditor.has(editor)) realtimeEnabledByEditor.set(editor, options.enableRealtime);
  trackedEditors.add(editor);
}

function isPanelVisible(editor: HTMLElement): boolean {
  return panelVisibleByEditor.get(editor) === true;
}

function maskGeneral(value: string, maskChar: string, revealStart: number, revealEnd: number): string {
  if (!value) return value;
  if (value.length <= revealStart + revealEnd) {
    return maskChar.repeat(value.length);
  }

  const prefix = value.slice(0, revealStart);
  const suffix = revealEnd > 0 ? value.slice(value.length - revealEnd) : '';
  return `${prefix}${maskChar.repeat(Math.max(1, value.length - revealStart - revealEnd))}${suffix}`;
}

function maskDigitsPreservingFormat(value: string, maskChar: string, revealLastDigits: number): string {
  const digitsOnly = value.replace(/\D/g, '');
  if (digitsOnly.length === 0) return value;

  let digitsSeen = 0;
  const digitsToMask = Math.max(0, digitsOnly.length - revealLastDigits);

  return value
    .split('')
    .map((char) => {
      if (!/\d/.test(char)) return char;
      digitsSeen += 1;
      return digitsSeen <= digitsToMask ? maskChar : char;
    })
    .join('');
}

function maskEmail(value: string, maskChar: string): string {
  const atIndex = value.indexOf('@');
  if (atIndex <= 0) return value;

  const localPart = value.slice(0, atIndex);
  const domainPart = value.slice(atIndex + 1);

  if (localPart.length <= 2) {
    return `${localPart[0] || ''}${maskChar}[at]${domainPart}`;
  }

  return `${localPart[0]}${maskChar.repeat(Math.max(1, localPart.length - 2))}${localPart[localPart.length - 1]}[at]${domainPart}`;
}

function maskIPv4(value: string, maskChar: string): string {
  const parts = value.split('.');
  if (parts.length !== 4) return value;

  return `${parts[0]}.${parts[1]}.${parts[2]}.${maskChar.repeat(Math.max(1, parts[3].length))}`;
}

function maskMatchPreview(match: string, type: PIIRedactionType, options: ResolvedPIIRedactionOptions): string {
  if (!match) return match;

  if (type === 'email') return maskEmail(match, options.maskChar);
  if (type === 'phone') return maskDigitsPreservingFormat(match, options.maskChar, 4);
  if (type === 'ssn') return maskDigitsPreservingFormat(match, options.maskChar, 4);
  if (type === 'credit-card') return maskDigitsPreservingFormat(match, options.maskChar, 4);
  if (type === 'ipv4') return maskIPv4(match, options.maskChar);

  if (type === 'api-key' || type === 'jwt') {
    return maskGeneral(match, options.maskChar, 0, 0);
  }

  return maskGeneral(match, options.maskChar, options.revealStart, options.revealEnd);
}

function buildRedactionReplacement(match: string, type: PIIRedactionType, options: ResolvedPIIRedactionOptions): string {
  if (options.redactionMode === 'mask') {
    return maskMatchPreview(match, type, options);
  }

  return `[${options.redactionToken}:${type.toUpperCase()}]`;
}

function createFindingId(type: PIIRedactionType): string {
  findingSequence += 1;
  return `pii-${type}-${Date.now().toString(36)}-${findingSequence.toString(36)}`;
}

function detect(editor: HTMLElement, options: ResolvedPIIRedactionOptions): Detection[] {
  return detectPII(editor, options.detectors, { skipCode: options.skipInCodeBlocks });
}

const occurrenceKey = (detection: Detection): string => `${detection.type}:${detection.value.toLowerCase()}`;

function truncate(value: string, limit = 120): string {
  if (value.length <= limit) return value;
  return `${value.slice(0, limit - 1).trimEnd()}...`;
}

function computeStats(findings: PIIFinding[], redactedCount: number): PIIRedactionStats {
  const stats = createEmptyStats(redactedCount);
  stats.total = findings.length;

  findings.forEach((finding) => {
    stats.byType[finding.type] += 1;
    if (finding.severity === 'high') stats.high += 1;
    else if (finding.severity === 'medium') stats.medium += 1;
    else stats.low += 1;
  });

  return stats;
}

function setPanelLiveMessage(panel: HTMLElement, message: string): void {
  const live = panel.querySelector<HTMLElement>('.rte-pii-redaction-live');
  if (live) live.textContent = message;
}

function updateRealtimeButtonText(editor: HTMLElement, panel: HTMLElement, options: ResolvedPIIRedactionOptions): void {
  const enabled = getRealtimeEnabled(editor, options);
  const { realtimeOnText, realtimeOffText } = options.labels;
  setSwitch(panel.querySelector<HTMLElement>('[data-action="toggle-realtime"]'), enabled, enabled ? realtimeOnText : realtimeOffText);
  setCommandButtonActiveState(editor, 'togglePIIRealtime', enabled);
}

function applyPanelLabels(panel: HTMLElement, options: ResolvedPIIRedactionOptions): void {
  const set = (selector: string, text: string) => {
    const element = panel.querySelector<HTMLElement>(selector);
    if (!element) return;
    element.textContent = text;
    element.hidden = !text;
  };
  set('[data-action="run-scan"]', options.labels.scanText);
  set('[data-action="redact-all"]', options.labels.redactAllText);
  set('.rte-pii-redaction-limits', options.labels.limitsText);
  set('.rte-pii-redaction-shortcut', options.labels.shortcutText);
}

function refreshPanel(editor: HTMLElement): void {
  const panel = panelByEditor.get(editor);
  if (!panel) return;

  const options = optionsByEditor.get(editor) || fallbackOptions;
  if (!options) return;

  const findings = findingsByEditor.get(editor) || [];
  const stats = statsByEditor.get(editor) || createEmptyStats(0);
  const readonly = isEditorReadonly(editor);

  const summaryEl = panel.querySelector<HTMLElement>('.rte-pii-redaction-summary');
  const listEl = panel.querySelector<HTMLElement>('.rte-pii-redaction-list');
  const redactAllButton = panel.querySelector<HTMLButtonElement>('[data-action="redact-all"]');

  if (!summaryEl || !listEl || !redactAllButton) return;

  const levels = (['high', 'medium', 'low'] as const).filter((level) => stats[level] > 0).map((level) => `${stats[level]} ${level} risk`);
  const prefix = options.labels.summaryPrefix ? `${options.labels.summaryPrefix}: ` : '';
  summaryEl.textContent = `${prefix}${countOf(stats.total, 'match', 'matches')}${levels.length ? `: ${levels.join(', ')}` : ''}.${
    stats.redactedCount ? ` ${stats.redactedCount} redacted.` : ''
  }`;
  redactAllButton.disabled = readonly || findings.length === 0;

  if (readonly) {
    setPanelLiveMessage(panel, options.labels.readonlyRedactionText);
  } else {
    setPanelLiveMessage(panel, `${stats.total} ${stats.total === 1 ? 'match' : 'matches'} found.`);
  }

  updateRealtimeButtonText(editor, panel, options);

  if (findings.length === 0) {
    listEl.innerHTML = `<li class="rte-pii-redaction-empty rte-ui-empty">${UI_ICONS.check}<strong>${escapeHtml(options.labels.noFindingsText)}</strong></li>`;
    return;
  }

  keepPanelFocus(panel, () => { listEl.innerHTML = findings
    .map((finding) => {
      const typeName = defaultDetectors[finding.type].label;
      const place =
        finding.location === 'link' ? options.labels.linkLocationText
        : finding.location === 'description' ? options.labels.descriptionLocationText
        : finding.location === 'attribute' ? options.labels.attributeLocationText
        : '';
      const line = (label: string, value: string) => `<p class="rte-pii-redaction-line">${escapeHtml(label)}: ${escapeHtml(value)}</p>`;
      return `
        <li class="rte-pii-redaction-item rte-ui-card">
          <button type="button" class="rte-pii-redaction-item-btn rte-ui-card-button" data-action="locate-finding" data-role="finding-button"
            data-finding-id="${escapeHtml(finding.id)}" title="${escapeHtml(options.labels.locateText)}">
            <span style="flex: 1;">
              <span class="rte-pii-redaction-type rte-ui-meta">${escapeHtml(typeName)}</span><br>
              <span class="rte-pii-redaction-match">${escapeHtml(truncate(finding.match, 80))}</span>
            </span>
            <span class="rte-pii-redaction-badge rte-ui-badge"${finding.severity === 'high' ? ' style="color: var(--rte-ui-error); border-color: currentColor;"' : ''}>${escapeHtml(finding.severity)} risk</span>
          </button>
          <div class="rte-ui-card-more" style="padding-left: 12px;">
            ${line(options.labels.maskedLabel, truncate(finding.masked, 80))}
            ${finding.excerpt ? line(options.labels.excerptLabel, finding.excerpt) : ''}
            ${place ? `<p>${escapeHtml(place)}</p>` : ''}
            <div class="rte-ui-row">
              <button type="button" class="rte-ui-button" data-action="redact-finding" data-finding-id="${escapeHtml(finding.id)}"
                aria-label="${escapeHtml(`${options.labels.redactText} ${finding.match}`)}"${readonly ? ' disabled' : ''}>${escapeHtml(options.labels.redactText)}</button>
            </div>
          </div>
        </li>
      `;
    })
    .join(''); });
}

function getRealtimeEnabled(editor: HTMLElement, options?: ResolvedPIIRedactionOptions): boolean {
  const stored = realtimeEnabledByEditor.get(editor);
  if (typeof stored === 'boolean') return stored;
  return options ? options.enableRealtime : true;
}

function recordDomHistoryTransaction(editor: HTMLElement, beforeHTML: string): void {
  if (beforeHTML === editor.innerHTML) return;
  const executor = (window as any).execEditorCommand || (window as any).executeEditorCommand;
  if (typeof executor !== 'function') return;

  try {
    executor('recordDomTransaction', editor, beforeHTML, editor.innerHTML);
  } catch {
    // History plugin may not be loaded.
  }
}

function dispatchEditorInput(editor: HTMLElement): void {
  editor.dispatchEvent(new Event('input', { bubbles: true }));
}

function emitRedactedEvent(editor: HTMLElement, count: number): void {
  editor.dispatchEvent(
    new CustomEvent('editora:pii-redacted', {
      bubbles: true,
      detail: {
        redactedCount: count,
      },
    }),
  );
}

function getFindingById(editor: HTMLElement, findingId: string): PIIFinding | undefined {
  const findings = findingsByEditor.get(editor) || [];
  return findings.find((item) => item.id === findingId);
}

function ensurePanel(editor: HTMLElement): HTMLElement {
  const existing = panelByEditor.get(editor);
  if (existing) return existing;

  const options = optionsByEditor.get(editor) || fallbackOptions || normalizeOptions();
  const panelId = `rte-pii-redaction-panel-${panelSequence++}`;

  const panel = document.createElement('section');
  panel.className = PANEL_CLASS;
  panel.id = panelId;

  panel.innerHTML = `
    <div class="rte-pii-redaction-body rte-ui-stack">
      <p class="rte-pii-redaction-summary rte-ui-summary"></p>
      <div class="rte-ui-row">
        <button type="button" class="rte-ui-button primary" data-action="redact-all">${escapeHtml(options.labels.redactAllText)}</button>
        <button type="button" class="rte-ui-button" data-action="run-scan">${escapeHtml(options.labels.scanText)}</button>
      </div>
      <button type="button" data-action="toggle-realtime"></button>
      <ul class="rte-pii-redaction-list rte-ui-list" role="list" aria-label="${escapeHtml(options.labels.panelTitle)}"></ul>
      <p class="rte-pii-redaction-limits rte-ui-help">${escapeHtml(options.labels.limitsText)}</p>
      <p class="rte-pii-redaction-shortcut rte-ui-help" hidden></p>
      <span class="rte-pii-redaction-live rte-ui-sr" aria-live="polite"></span>
    </div>
  `;

  panel.addEventListener('click', (event) => {
    const target = event.target as HTMLElement | null;
    const actionEl = target?.closest<HTMLElement>('[data-action]');
    if (!actionEl) return;

    const action = actionEl.getAttribute('data-action') || '';
    const resolved = optionsByEditor.get(editor) || fallbackOptions || options;
    optionsByEditor.set(editor, resolved);
    ensureEditorState(editor, resolved);

    if (action === 'run-scan') {
      void runPIIScan(editor, resolved, true);
      return;
    }

    if (action === 'toggle-realtime') {
      const next = !getRealtimeEnabled(editor, resolved);
      realtimeEnabledByEditor.set(editor, next);
      updateRealtimeButtonText(editor, panel, resolved);
      if (next) {
        void runPIIScan(editor, resolved, true);
      }
      return;
    }

    if (action === 'redact-all') {
      void redactAllFindings(editor, resolved);
      return;
    }

    if (action === 'locate-finding') {
      const findingId = actionEl.getAttribute('data-finding-id') || '';
      const finding = getFindingById(editor, findingId);
      if (!finding) return;
      locateFinding(editor, finding, resolved);
      return;
    }

    if (action === 'redact-finding') {
      const findingId = actionEl.getAttribute('data-finding-id') || '';
      void redactSingleFinding(editor, findingId, resolved);
    }
  });

  panel.addEventListener('keydown', (event) => {

    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;

    const focusable = Array.from(panel.querySelectorAll<HTMLButtonElement>('[data-role="finding-button"]'));
    if (focusable.length === 0) return;

    const active = document.activeElement as HTMLElement | null;
    const currentIndex = focusable.findIndex((button) => button === active);
    if (currentIndex === -1) return;

    event.preventDefault();
    const offset = event.key === 'ArrowDown' ? 1 : -1;
    const nextIndex = (currentIndex + offset + focusable.length) % focusable.length;
    focusable[nextIndex].focus();
  });
  panelByEditor.set(editor, panel);
  panelVisibleByEditor.set(editor, false);
  refreshPanel(editor);

  return panel;
}

function hidePanel(editor: HTMLElement, focusEditor = false): void {
  const panel = panelByEditor.get(editor);
  if (!panel || !isPanelVisible(editor)) return;

  undockPanel(panel);

  if (focusEditor) {
    editor.focus({ preventScroll: true });
  }
}

function showPanel(editor: HTMLElement): void {
  pruneDisconnectedEditors();
  const panel = ensurePanel(editor);

  const { labels } = optionsByEditor.get(editor) || fallbackOptions || normalizeOptions();
  dockPanel({
    editor,
    panel,
    title: labels.panelTitle,
    closeLabel: `${labels.closeText} ${labels.panelTitle}`,
    onHidden: () => {
      panelVisibleByEditor.set(editor, false);
      setCommandButtonActiveState(editor, 'togglePIIRedactionPanel', false);
    },
  });
  panelVisibleByEditor.set(editor, true);
  setCommandButtonActiveState(editor, 'togglePIIRedactionPanel', true);
  // What the panel says has to be about the text as it is now, not about nothing.
  const options = optionsByEditor.get(editor) || fallbackOptions;
  if (options) void runPIIScan(editor, options, true);
  else refreshPanel(editor);

  const firstButton = panel.querySelector<HTMLButtonElement>('[data-action="run-scan"]');
  firstButton?.focus();
}

function togglePanel(editor: HTMLElement, explicit?: boolean): boolean {
  const visible = isPanelVisible(editor);
  const next = typeof explicit === 'boolean' ? explicit : !visible;
  if (next) showPanel(editor);
  else hidePanel(editor);
  return true;
}

function getEditorTextSnapshot(editor: HTMLElement, options: ResolvedPIIRedactionOptions): string {
  const text = options.normalizeText(editor.innerText || editor.textContent || '');
  const html = editor.innerHTML;
  return `${text.length}:${hashString(text)}:${html.length}:${hashString(html)}:${options.detectorSignature}`;
}

/** The place a finding is about, looked up again: the text may have moved since the scan. */
function findDetection(editor: HTMLElement, finding: PIIFinding, options: ResolvedPIIRedactionOptions): Detection | undefined {
  const key = `${finding.type}:${finding.match.toLowerCase()}`;
  return detect(editor, options).filter((detection) => occurrenceKey(detection) === key)[finding.occurrence - 1];
}

function locateFinding(editor: HTMLElement, finding: PIIFinding, options: ResolvedPIIRedactionOptions): boolean {
  const detection = findDetection(editor, finding, options);
  const selection = activeSelection();
  if (!detection || !selection) return false;

  const range = document.createRange();
  if (detection.parts?.length) {
    const last = detection.parts[detection.parts.length - 1];
    range.setStart(detection.parts[0].node, detection.parts[0].start);
    range.setEnd(last.node, last.end);
  } else if (detection.element) {
    if (detection.element.textContent) range.selectNodeContents(detection.element);
    else range.selectNode(detection.element);
  }

  editor.focus({ preventScroll: true });
  selection.removeAllRanges();
  selection.addRange(range);
  revealFromPanel(panelByEditor.get(editor), getElementFromNode(range.startContainer));
  return true;
}

async function runPIIScan(editor: HTMLElement, options: ResolvedPIIRedactionOptions, force = false): Promise<PIIFinding[]> {
  ensureEditorState(editor, options);

  const snapshot = getEditorTextSnapshot(editor, options);
  if (!force && snapshotByEditor.get(editor) === snapshot) {
    return findingsByEditor.get(editor) || [];
  }

  const version = (scanVersionByEditor.get(editor) || 0) + 1;
  scanVersionByEditor.set(editor, version);

  const occurrences = new Map<string, number>();
  const detections = detect(editor, options);
  const nextFindings: PIIFinding[] = detections.slice(0, options.maxFindings).map((detection) => {
    const occurrence = (occurrences.get(occurrenceKey(detection)) || 0) + 1;
    occurrences.set(occurrenceKey(detection), occurrence);
    return {
      id: createFindingId(detection.type),
      type: detection.type,
      severity: detection.severity,
      match: detection.value,
      masked: maskMatchPreview(detection.value, detection.type, options),
      occurrence,
      excerpt: detection.excerpt,
      suggestion: 'Review and redact this value before external sharing.',
      location: detection.location,
    };
  });

  if (scanVersionByEditor.get(editor) !== version) {
    return findingsByEditor.get(editor) || [];
  }

  const previousRedacted = statsByEditor.get(editor)?.redactedCount || 0;
  const nextStats = computeStats(nextFindings, previousRedacted);

  snapshotByEditor.set(editor, snapshot);
  findingsByEditor.set(editor, nextFindings);
  statsByEditor.set(editor, nextStats);
  refreshPanel(editor);

  editor.dispatchEvent(
    new CustomEvent('editora:pii-scan', {
      bubbles: true,
      detail: {
        findings: nextFindings,
        stats: nextStats,
      },
    }),
  );

  return nextFindings;
}

async function redactSingleFinding(
  editor: HTMLElement,
  findingId: string,
  options: ResolvedPIIRedactionOptions,
): Promise<boolean> {
  if (isEditorReadonly(editor)) {
    const panel = panelByEditor.get(editor);
    if (panel) setPanelLiveMessage(panel, options.labels.readonlyRedactionText);
    return false;
  }

  const finding = getFindingById(editor, findingId);
  if (!finding) return false;

  const detection = findDetection(editor, finding, options);
  if (!detection) return false;

  const beforeHTML = editor.innerHTML;
  redactDetections([detection], (item) => buildRedactionReplacement(item.value, item.type, options));
  recordDomHistoryTransaction(editor, beforeHTML);
  dispatchEditorInput(editor);

  const previous = statsByEditor.get(editor)?.redactedCount || 0;
  await runPIIScan(editor, options, true);

  const stats = statsByEditor.get(editor);
  if (stats) {
    stats.redactedCount = previous + 1;
    refreshPanel(editor);
  }

  emitRedactedEvent(editor, 1);
  return true;
}

async function redactAllFindings(editor: HTMLElement, options: ResolvedPIIRedactionOptions): Promise<number> {
  if (isEditorReadonly(editor)) {
    const panel = panelByEditor.get(editor);
    if (panel) setPanelLiveMessage(panel, options.labels.readonlyRedactionText);
    return 0;
  }

  const beforeHTML = editor.innerHTML;
  const detections = detect(editor, options);
  const total = detections.length;
  if (total === 0) {
    await runPIIScan(editor, options, true);
    return 0;
  }

  redactDetections(detections, (item) => buildRedactionReplacement(item.value, item.type, options));
  recordDomHistoryTransaction(editor, beforeHTML);
  dispatchEditorInput(editor);

  const previous = statsByEditor.get(editor)?.redactedCount || 0;
  await runPIIScan(editor, options, true);

  const stats = statsByEditor.get(editor);
  if (stats) {
    stats.redactedCount = previous + total;
    refreshPanel(editor);
  }

  emitRedactedEvent(editor, total);
  return total;
}

function scheduleRealtimeScan(editor: HTMLElement): void {
  const options = optionsByEditor.get(editor) || fallbackOptions;
  if (!options) return;
  if (!getRealtimeEnabled(editor, options)) return;
  if (isEditorReadonly(editor)) return;

  clearDebounceTimer(editor);
  const timer = window.setTimeout(whilePageLives(() => {
    activeDebounceTimers.delete(timer);
    debounceTimerByEditor.delete(editor);
    void runPIIScan(editor, options, false);
  }), options.debounceMs);

  activeDebounceTimers.add(timer);
  debounceTimerByEditor.set(editor, timer);
}

function getKeyboardEventKey(event: KeyboardEvent): string {
  return typeof event.key === 'string' ? event.key.toLowerCase() : '';
}

function isTogglePanelShortcut(event: KeyboardEvent): boolean {
  const key = getKeyboardEventKey(event);
  return (event.metaKey || event.ctrlKey) && event.altKey && event.shiftKey && key === 'i';
}

function isScanShortcut(event: KeyboardEvent): boolean {
  const key = getKeyboardEventKey(event);
  return (event.metaKey || event.ctrlKey) && event.altKey && event.shiftKey && key === 'u';
}

function isRedactShortcut(event: KeyboardEvent): boolean {
  const key = getKeyboardEventKey(event);
  return (event.metaKey || event.ctrlKey) && event.altKey && event.shiftKey && key === 'm';
}

function isRealtimeShortcut(event: KeyboardEvent): boolean {
  const key = getKeyboardEventKey(event);
  return (event.metaKey || event.ctrlKey) && event.altKey && event.shiftKey && key === 'y';
}

function resolveEditorFromKeyboardEvent(event: KeyboardEvent): HTMLElement | null {
  const targetElement = getElementFromNode(event.target as Node | null);

  if (targetElement) {
    const directContent = targetElement.closest(EDITOR_CONTENT_SELECTOR) as HTMLElement | null;
    if (directContent) return directContent;

    const host = targetElement.closest(EDITOR_HOST_SELECTOR);
    if (host) {
      const hostContent = resolveContentFromHost(host);
      if (hostContent) return hostContent;
    }

    const panel = targetElement.closest(`.${PANEL_CLASS}`);
    if (panel) {
      const entry = Array.from(panelByEditor.entries()).find(([, candidatePanel]) => candidatePanel === panel);
      if (entry) return entry[0];
    }
  }

  const selection = activeSelection();
  if (selection && selection.rangeCount > 0) {
    const fromSelection = getElementFromNode(selection.getRangeAt(0).startContainer)?.closest(
      EDITOR_CONTENT_SELECTOR,
    ) as HTMLElement | null;
    if (fromSelection) return fromSelection;
  }

  return null;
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
      border-radius: 0;
      border-right: 1px solid #ccc;
    }

    .rte-toolbar-group-items.${TOOLBAR_GROUP_CLASS} .rte-toolbar-item:last-child .rte-toolbar-button,
    .editora-toolbar-group-items.${TOOLBAR_GROUP_CLASS} .editora-toolbar-item:last-child .editora-toolbar-button,
    .rte-toolbar-group-items.${LEGACY_TOOLBAR_GROUP_CLASS} .rte-toolbar-item:last-child .rte-toolbar-button,
    .editora-toolbar-group-items.${LEGACY_TOOLBAR_GROUP_CLASS} .editora-toolbar-item:last-child .editora-toolbar-button {
      border-right: none;
    }

    .rte-toolbar-button[data-command="togglePIIRealtime"].active,
    .editora-toolbar-button[data-command="togglePIIRealtime"].active {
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
    ${DARK_THEME_SELECTOR} .editora-toolbar-group-items.${LEGACY_TOOLBAR_GROUP_CLASS} .editora-toolbar-button svg
    {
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

function bindGlobalHandlers(options: ResolvedPIIRedactionOptions): void {
  fallbackOptions = options;

  if (!globalFocusInHandler) {
    globalFocusInHandler = (event: FocusEvent) => {
      pruneDisconnectedEditors();

      const target = event.target as HTMLElement | null;
      const editor = target?.closest(EDITOR_CONTENT_SELECTOR) as HTMLElement | null;
      if (!editor) return;
      if (!optionsByEditor.owns(editor)) return;

      lastActiveEditor = editor;
      const resolved = optionsByEditor.get(editor) || options;
      ensureEditorState(editor, resolved);
      optionsByEditor.set(editor, resolved);

      setCommandButtonActiveState(editor, 'togglePIIRedactionPanel', isPanelVisible(editor));
      setCommandButtonActiveState(editor, 'togglePIIRealtime', getRealtimeEnabled(editor, resolved));

      const panel = panelByEditor.get(editor);
      if (panel) {
        updateRealtimeButtonText(editor, panel, resolved);
      }
    };

    document.addEventListener('focusin', globalFocusInHandler, true);
  }

  if (!globalInputHandler) {
    globalInputHandler = (event: Event) => {
      const target = event.target as HTMLElement | null;
      const editor = target?.closest(EDITOR_CONTENT_SELECTOR) as HTMLElement | null;
      if (!editor) return;
      if (!optionsByEditor.owns(editor)) return;

      lastActiveEditor = editor;
      scheduleRealtimeScan(editor);
    };

    document.addEventListener('input', globalInputHandler, true);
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
        return;
      }

      if (isScanShortcut(event)) {
        event.preventDefault();
        event.stopPropagation();
        void runPIIScan(editor, resolved, true);
        showPanel(editor);
        return;
      }

      if (isRedactShortcut(event)) {
        event.preventDefault();
        event.stopPropagation();
        if (!isEditorReadonly(editor)) {
          void redactAllFindings(editor, resolved);
          showPanel(editor);
        }
        return;
      }

      if (isRealtimeShortcut(event)) {
        event.preventDefault();
        event.stopPropagation();
        const next = !getRealtimeEnabled(editor, resolved);
        realtimeEnabledByEditor.set(editor, next);

        const panel = panelByEditor.get(editor);
        if (panel) {
          updateRealtimeButtonText(editor, panel, resolved);
        }

        setCommandButtonActiveState(editor, 'togglePIIRealtime', next);
        if (next) {
          void runPIIScan(editor, resolved, true);
        }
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

  if (globalInputHandler) {
    document.removeEventListener('input', globalInputHandler, true);
    globalInputHandler = null;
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

  trackedEditors.forEach((editor) => clearDebounceTimer(editor));
  trackedEditors.clear();

  fallbackOptions = null;
  lastActiveEditor = null;
}

export const PIIRedactionPlugin = (rawOptions: PIIRedactionPluginOptions = {}): Plugin => {
  const options = normalizeOptions(rawOptions);
  const instanceEditors = new Set<HTMLElement>();
  ensureStylesInjected();

  const plugin: Plugin = {
    name: 'piiRedaction',

    toolbar: [
      {
        id: 'piiRedactionGroup',
        label: 'PII Redaction',
        type: 'group',
        command: 'piiRedaction',
        items: [
          {
            id: 'piiRedaction',
            label: 'Personal Data',
            command: 'togglePIIRedactionPanel',
            shortcut: 'Mod-Alt-Shift-i',
            icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" focusable="false" aria-hidden="true"><path d="M12 3.5 19 6.5v4.8c0 4.4-2.7 8.1-7 9.2-4.3-1.1-7-4.8-7-9.2V6.5l7-3Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M8.8 11.6h6.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="12" cy="11.6" r="1.2" fill="currentColor"/></svg>',
          },
          {
            id: 'piiScan',
            label: 'Check for Personal Data',
            command: 'runPIIScan',
            shortcut: 'Mod-Alt-Shift-u',
            icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" focusable="false" aria-hidden="true"><rect x="4.5" y="3.5" width="11" height="15" rx="2" stroke="currentColor" stroke-width="1.6"/><path d="M7.5 8.2h5M7.5 11.2h5M7.5 14.2h3.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="16.8" cy="16.8" r="2.8" stroke="currentColor" stroke-width="1.6"/><path d="m18.8 18.8 2 2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
          },
          {
            id: 'piiRedactAll',
            label: 'Redact All Personal Data',
            command: 'redactAllPII',
            shortcut: 'Mod-Alt-Shift-m',
            icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" focusable="false" aria-hidden="true"><path d="M5 18h14" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M7 6h10l-1 8H8L7 6Z" stroke="currentColor" stroke-width="1.7"/><path d="m9 9 6 4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
          },
          {
            id: 'piiRealtime',
            label: 'Check for Personal Data While Typing',
            command: 'togglePIIRealtime',
            shortcut: 'Mod-Alt-Shift-y',
            icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" focusable="false" aria-hidden="true"><path d="M12 3v4M12 17v4M4 12h4M16 12h4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="12" cy="12" r="4" stroke="currentColor" stroke-width="1.7"/></svg>',
          },
        ],
      },
    ],

    commands: {
      piiRedaction: (_value?: unknown, context?: { editorElement?: unknown; contentElement?: unknown }) => {
        const editor = resolveEditorFromContext(context);
        if (!editor) return false;

        const resolved = optionsByEditor.get(editor) || options;
        ensureEditorState(editor, resolved);
        optionsByEditor.set(editor, resolved);

        lastActiveEditor = editor;
        showPanel(editor);
        void runPIIScan(editor, resolved, false);
        return true;
      },

      togglePIIRedactionPanel: (value?: boolean, context?: { editorElement?: unknown; contentElement?: unknown }) => {
        const editor = resolveEditorFromContext(context);
        if (!editor) return false;

        const resolved = optionsByEditor.get(editor) || options;
        ensureEditorState(editor, resolved);
        optionsByEditor.set(editor, resolved);

        lastActiveEditor = editor;
        const toggled = togglePanel(editor, typeof value === 'boolean' ? value : undefined);

        if (isPanelVisible(editor)) {
          void runPIIScan(editor, resolved, false);
        }

        return toggled;
      },

      runPIIScan: async (_value?: unknown, context?: { editorElement?: unknown; contentElement?: unknown }) => {
        const editor = resolveEditorFromContext(context);
        if (!editor) return false;

        const resolved = optionsByEditor.get(editor) || options;
        ensureEditorState(editor, resolved);
        optionsByEditor.set(editor, resolved);

        lastActiveEditor = editor;
        await runPIIScan(editor, resolved, true);
        showPanel(editor);
        return true;
      },

      redactAllPII: async (_value?: unknown, context?: { editorElement?: unknown; contentElement?: unknown }) => {
        const editor = resolveEditorFromContext(context);
        if (!editor) return false;

        const resolved = optionsByEditor.get(editor) || options;
        ensureEditorState(editor, resolved);
        optionsByEditor.set(editor, resolved);

        lastActiveEditor = editor;
        const total = await redactAllFindings(editor, resolved);
        if (total > 0) showPanel(editor);
        return total > 0;
      },

      redactPIIFinding: async (
        value?: string,
        context?: { editorElement?: unknown; contentElement?: unknown },
      ) => {
        const editor = resolveEditorFromContext(context);
        if (!editor || typeof value !== 'string' || !value) return false;

        const resolved = optionsByEditor.get(editor) || options;
        ensureEditorState(editor, resolved);
        optionsByEditor.set(editor, resolved);

        lastActiveEditor = editor;
        return redactSingleFinding(editor, value, resolved);
      },

      togglePIIRealtime: (value?: boolean, context?: { editorElement?: unknown; contentElement?: unknown }) => {
        const editor = resolveEditorFromContext(context);
        if (!editor) return false;

        const resolved = optionsByEditor.get(editor) || options;
        ensureEditorState(editor, resolved);
        optionsByEditor.set(editor, resolved);

        const next = typeof value === 'boolean' ? value : !getRealtimeEnabled(editor, resolved);
        realtimeEnabledByEditor.set(editor, next);

        const panel = panelByEditor.get(editor);
        if (panel) {
          updateRealtimeButtonText(editor, panel, resolved);
        }

        setCommandButtonActiveState(editor, 'togglePIIRealtime', next);

        if (next) {
          void runPIIScan(editor, resolved, true);
        }

        return true;
      },

      getPIIRedactionFindings: (
        value?: unknown,
        context?: { editorElement?: unknown; contentElement?: unknown },
      ) => {
        const editor = resolveEditorFromContext(context);
        if (!editor) return false;

        const findings = findingsByEditor.get(editor) || [];
        const stats = statsByEditor.get(editor) || createEmptyStats(0);
        const findingsSnapshot = findings.map((finding) => ({ ...finding }));
        const statsSnapshot: PIIRedactionStats = {
          ...stats,
          byType: { ...stats.byType },
        };

        if (typeof value === 'function') {
          try {
            (value as (findings: PIIFinding[], stats: PIIRedactionStats) => void)(findingsSnapshot, statsSnapshot);
          } catch {
            // Ignore callback errors.
          }
        }

        (editor as any).__piiRedactionFindings = findingsSnapshot;
        editor.dispatchEvent(
          new CustomEvent('editora:pii-findings', {
            bubbles: true,
            detail: { findings: findingsSnapshot, stats: statsSnapshot },
          }),
        );

        return true;
      },

      setPIIRedactionOptions: (
        value?: Partial<PIIRedactionPluginOptions>,
        context?: { editorElement?: unknown; contentElement?: unknown },
      ) => {
        const editor = resolveEditorFromContext(context);
        if (!editor || !value || typeof value !== 'object') return false;

        const current = optionsByEditor.get(editor) || options;
        const merged = normalizeOptions({
          ...toRawOptions(current),
          ...value,
          labels: {
            ...current.labels,
            ...(value.labels || {}),
          },
          detectors: {
            ...(toRawOptions(current).detectors || {}),
            ...(value.detectors || {}),
          },
          normalizeText: value.normalizeText || current.normalizeText,
        });

        optionsByEditor.set(editor, merged);
        if (typeof value.enableRealtime === 'boolean') {
          realtimeEnabledByEditor.set(editor, value.enableRealtime);
        }

        const panel = panelByEditor.get(editor);
        if (panel) {
          applyPanelLabels(panel, merged);
          refreshPanel(editor);
          updateRealtimeButtonText(editor, panel, merged);
        }

        void runPIIScan(editor, merged, true);
        return true;
      },
    },

    keymap: {
      'Mod-Alt-Shift-i': 'togglePIIRedactionPanel',
      'Mod-Alt-Shift-I': 'togglePIIRedactionPanel',
      'Mod-Alt-Shift-u': 'runPIIScan',
      'Mod-Alt-Shift-U': 'runPIIScan',
      'Mod-Alt-Shift-m': 'redactAllPII',
      'Mod-Alt-Shift-M': 'redactAllPII',
      'Mod-Alt-Shift-y': 'togglePIIRealtime',
      'Mod-Alt-Shift-Y': 'togglePIIRealtime',
    },

    init: function init(this: any, context?: { editorElement?: HTMLElement }) {
      pluginInstanceCount += 1;

      const runtimeConfig =
        this && typeof this.__pluginConfig === 'object'
          ? normalizeOptions({ ...toRawOptions(options), ...(this.__pluginConfig as PIIRedactionPluginOptions) })
          : options;

      if (this && typeof this === 'object') optionsByEditor.register(this, runtimeConfig);
      bindGlobalHandlers(runtimeConfig);

      // The editor may not have built its text area yet: its options are found through the plugin then.
      const editor = initEditor(context, EDITOR_CONTENT_SELECTOR);
      if (!editor) return;

      lastActiveEditor = editor;
      instanceEditors.add(editor);
      ensureEditorState(editor, runtimeConfig);
      optionsByEditor.set(editor, runtimeConfig);
      setCommandButtonActiveState(editor, 'togglePIIRedactionPanel', false);
      setCommandButtonActiveState(editor, 'togglePIIRealtime', runtimeConfig.enableRealtime);

      if (runtimeConfig.enableRealtime) {
        scheduleRealtimeScan(editor);
      }
    },

    destroy: () => {
      instanceEditors.forEach((editor) => cleanupEditorState(editor));
      instanceEditors.clear();

      pluginInstanceCount = Math.max(0, pluginInstanceCount - 1);
      if (pluginInstanceCount > 0) return;

      activeDebounceTimers.forEach((timerId) => {
        window.clearTimeout(timerId);
      });
      activeDebounceTimers.clear();

      unbindGlobalHandlers();
    },
  };
  return optionsByEditor.register(plugin, options);
};
