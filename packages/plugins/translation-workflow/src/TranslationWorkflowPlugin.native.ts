import { meantRange } from '../../shared/meantRange';
import { whilePageLives } from '../../shared/whilePageLives';
import { parseHtmlInert } from '../../shared/parseHtml';
import { recordDomHistory } from '../../shared/historyHelpers';
import type { Plugin } from '@editora/core';
import { EditorOptions, initEditor, soleEditor } from '../../shared/editorPlugins';
import { keepPanelFocus } from '../../shared/dialogHelpers';
import { dockPanel, revealFromPanel, undockPanel } from '../../shared/panelDock';
import { issueSummary, setSwitch, severityIcon, UI_ICONS } from '../../shared/uiKit';
import { createStyleElement } from '../../shared/injectedStyles';
import { activeSelection } from '../../shared/shadowSelection';

const EDITOR_CONTENT_SELECTOR = '.rte-content, .editora-content';
const EDITOR_HOST_SELECTOR = '[data-editora-editor], .rte-editor, .editora-editor, editora-editor';
const COMMAND_EDITOR_CONTEXT_KEY = '__editoraCommandEditorRoot';
const STYLE_ID = 'rte-translation-workflow-styles';
const PANEL_CLASS = 'rte-translation-workflow-panel';
const TOOLBAR_GROUP_CLASS = 'translation-workflow';
const LEGACY_TOOLBAR_GROUP_CLASS = 'translationWorkflow';
const DARK_THEME_SELECTOR = ':is([data-theme="dark"], .dark, .editora-theme-dark, .rte-theme-dark)';

const DEFAULT_SEGMENT_SELECTOR = [
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'li',
  'td',
  'th',
  'blockquote',
  'figcaption',
].join(', ');

const NAVIGATION_KEYS = new Set(['ArrowUp', 'ArrowDown', 'Home', 'End']);

export type TranslationWorkflowIssueType =
  | 'missing-target'
  | 'token-mismatch'
  | 'untranslated'
  | 'length-out-of-range';
export type TranslationWorkflowIssueSeverity = 'error' | 'warning' | 'info';

export interface TranslationWorkflowIssue {
  id: string;
  type: TranslationWorkflowIssueType;
  severity: TranslationWorkflowIssueSeverity;
  message: string;
  segmentId?: string;
  sourceText?: string;
  targetText?: string;
  suggestion?: string;
}

export interface TranslationWorkflowSegment {
  id: string;
  tagName: string;
  index: number;
  text: string;
  sourceText: string;
  locked: boolean;
}

export interface TranslationWorkflowSegmentState {
  id: string;
  tagName: string;
  index: number;
  sourceLength: number;
  targetLength: number;
  locked: boolean;
}

export interface TranslationWorkflowLocaleRule {
  locale: string;
  label?: string;
  minLengthRatio?: number;
  maxLengthRatio?: number;
  requireDifferentFromSource?: boolean;
  preserveTokens?: boolean;
}

export interface TranslationWorkflowLabels {
  panelTitle?: string;
  /** @deprecated The panel is named by `panelTitle`. */
  panelAriaLabel?: string;
  sourceLocaleLabel?: string;
  targetLocaleLabel?: string;
  validateText?: string;
  captureSourceText?: string;
  /** @deprecated The panel no longer shows this text. */
  lockSelectedText?: string;
  /** @deprecated The panel no longer shows this text. */
  unlockSelectedText?: string;
  lockSegmentAriaLabel?: string;
  unlockSegmentAriaLabel?: string;
  realtimeOnText?: string;
  realtimeOffText?: string;
  closeText?: string;
  summaryPrefix?: string;
  noIssuesText?: string;
  issuesLabel?: string;
  segmentsLabel?: string;
  sourcePreviewLabel?: string;
  /** @deprecated The panel no longer shows this text. */
  targetPreviewLabel?: string;
  helperText?: string;
  shortcutText?: string;
  readonlySegmentMessage?: string;
  sourceCapturedMessage?: string;
  /** @deprecated The panel no longer shows this text. */
  selectedSegmentPrefix?: string;
  missingTargetMessage?: string;
  tokenMismatchMessage?: string;
  untranslatedMessage?: string;
  lengthOutOfRangeMessage?: string;
}

export interface TranslationWorkflowPluginOptions {
  sourceLocale?: string;
  targetLocale?: string;
  locales?: string[];
  localeRules?: TranslationWorkflowLocaleRule[];
  enableRealtime?: boolean;
  debounceMs?: number;
  maxIssues?: number;
  maxSegments?: number;
  minSourceLengthForRatio?: number;
  segmentSelector?: string;
  /**
   * The document in the source language, matched to this one segment by segment in order. Without it the source is
   * the text the editor opens with, which is right when you translate over a copy of the original.
   */
  sourceHtml?: string;
  labels?: TranslationWorkflowLabels;
  normalizeText?: (value: string) => string;
}

export interface TranslationWorkflowRuntimeState {
  sourceLocale: string;
  targetLocale: string;
  realtimeEnabled: boolean;
  selectedSegmentId: string | null;
  segmentCount: number;
  lockedSegmentCount: number;
  issues: TranslationWorkflowIssue[];
  segments: TranslationWorkflowSegmentState[];
  lastRunAt: string | null;
}

interface ResolvedTranslationWorkflowLocaleRule {
  locale: string;
  label: string;
  minLengthRatio: number;
  maxLengthRatio: number;
  requireDifferentFromSource: boolean;
  preserveTokens: boolean;
}

interface ResolvedTranslationWorkflowOptions {
  sourceLocale: string;
  targetLocale: string;
  locales: string[];
  localeRules: ResolvedTranslationWorkflowLocaleRule[];
  enableRealtime: boolean;
  debounceMs: number;
  maxIssues: number;
  maxSegments: number;
  minSourceLengthForRatio: number;
  sourceHtml: string;
  segmentSelector: string;
  labels: Required<TranslationWorkflowLabels>;
  normalizeText: (value: string) => string;
}

interface TranslationWorkflowEditorState {
  sourceLocale: string;
  targetLocale: string;
  selectedSegmentId: string | null;
  realtimeEnabled: boolean;
  segments: TranslationWorkflowSegment[];
  issues: TranslationWorkflowIssue[];
  sourceTextBySegmentId: Map<string, string>;
  lockedSegmentIds: Set<string>;
  lockedHtmlBySegmentId: Map<string, string>;
  snapshot: string;
  lastRunAt: string | null;
}

const defaultLocaleRules: ResolvedTranslationWorkflowLocaleRule[] = [
  {
    locale: 'en',
    label: 'English',
    minLengthRatio: 0.6,
    maxLengthRatio: 1.4,
    requireDifferentFromSource: false,
    preserveTokens: true,
  },
  {
    locale: 'fr',
    label: 'French',
    minLengthRatio: 0.75,
    maxLengthRatio: 1.7,
    requireDifferentFromSource: true,
    preserveTokens: true,
  },
  {
    locale: 'de',
    label: 'German',
    minLengthRatio: 0.8,
    maxLengthRatio: 1.9,
    requireDifferentFromSource: true,
    preserveTokens: true,
  },
  {
    locale: 'es',
    label: 'Spanish',
    minLengthRatio: 0.7,
    maxLengthRatio: 1.7,
    requireDifferentFromSource: true,
    preserveTokens: true,
  },
  {
    locale: 'it',
    label: 'Italian',
    minLengthRatio: 0.7,
    maxLengthRatio: 1.7,
    requireDifferentFromSource: true,
    preserveTokens: true,
  },
  {
    locale: 'ja',
    label: 'Japanese',
    minLengthRatio: 0.45,
    maxLengthRatio: 1.2,
    requireDifferentFromSource: true,
    preserveTokens: true,
  },
  {
    locale: 'zh',
    label: 'Chinese',
    minLengthRatio: 0.4,
    maxLengthRatio: 1.2,
    requireDifferentFromSource: true,
    preserveTokens: true,
  },
];

const PART_NAMES: Record<string, string> = {
  p: 'Paragraph', li: 'List item', td: 'Table cell', th: 'Table heading', blockquote: 'Quote', pre: 'Code',
  figcaption: 'Caption', caption: 'Caption', dt: 'Term', dd: 'Definition',
};

const partName = (tagName: string): string => (/^h[1-6]$/i.test(tagName) ? 'Heading' : PART_NAMES[tagName.toLowerCase()] ?? 'Text');

/** "French (France)" for "fr-FR", or the code itself where the browser does not know it. */
function localeName(locale: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language', style: 'short', languageDisplay: 'standard' } as Intl.DisplayNamesOptions).of(locale) || locale;
  } catch {
    return locale;
  }
}

const defaultLabels: Required<TranslationWorkflowLabels> = {
  panelTitle: 'Translation',
  panelAriaLabel: 'Translation panel',
  sourceLocaleLabel: 'From',
  targetLocaleLabel: 'To',
  validateText: 'Check now',
  captureSourceText: 'Use the current text as the original',
  lockSelectedText: 'Lock',
  unlockSelectedText: 'Unlock',
  lockSegmentAriaLabel: 'Lock this part',
  unlockSegmentAriaLabel: 'Unlock this part',
  realtimeOnText: 'Check while typing',
  realtimeOffText: 'Check while typing',
  closeText: 'Close',
  summaryPrefix: '',
  noIssuesText: 'Nothing to fix in this translation.',
  issuesLabel: 'To fix',
  segmentsLabel: 'Parts of the document',
  sourcePreviewLabel: 'Original',
  targetPreviewLabel: 'Translation',
  helperText: 'Each part is compared with the original text. Lock a part once it is approved, so it cannot be changed by mistake.',
  shortcutText: '',
  readonlySegmentMessage: 'This part is locked. Unlock it to make changes.',
  sourceCapturedMessage: 'The current text is now the original.',
  selectedSegmentPrefix: 'Selected',
  missingTargetMessage: 'Not translated yet',
  tokenMismatchMessage: 'A placeholder is missing or changed',
  untranslatedMessage: 'Same as the original',
  lengthOutOfRangeMessage: 'Much shorter or longer than expected',
};

const optionsByEditor = new EditorOptions<ResolvedTranslationWorkflowOptions>();
const rawOptionsByEditor = new EditorOptions<TranslationWorkflowPluginOptions>();
const stateByEditor = new WeakMap<HTMLElement, TranslationWorkflowEditorState>();
const panelByEditor = new Map<HTMLElement, HTMLElement>();
const panelVisibleByEditor = new WeakMap<HTMLElement, boolean>();
const debounceTimerByEditor = new WeakMap<HTMLElement, number>();
const trackedEditors = new Set<HTMLElement>();

let pluginInstanceCount = 0;
let segmentSequence = 0;
let issueSequence = 0;
let panelSequence = 0;
let fallbackOptions: ResolvedTranslationWorkflowOptions | null = null;
let lastActiveEditor: HTMLElement | null = null;

let globalFocusInHandler: ((event: FocusEvent) => void) | null = null;
let globalInputHandler: ((event: Event) => void) | null = null;
let globalBeforeInputHandler: ((event: Event) => void) | null = null;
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

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function sanitizeLocale(value: string | undefined): string {
  return (value || '').trim() || 'en-US';
}

function normalizeLocaleKey(value: string): string {
  return value.trim().toLowerCase();
}

function escapeAttributeValue(value: string): string {
  return value.replace(/"/g, '&quot;');
}

function truncateText(value: string, maxLength = 120): string {
  if (value.length <= maxLength) return value;
  return `${value.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
}

function extractTokens(text: string): string[] {
  const matches = text.match(/\{\{[^{}]+\}\}|%[A-Z0-9_]+%|\$\{[^{}]+\}/gi);
  if (!matches || matches.length === 0) return [];
  return matches.map((token) => token.trim()).filter(Boolean);
}

function hasSameTokens(sourceText: string, targetText: string): boolean {
  const sourceTokens = extractTokens(sourceText).sort();
  const targetTokens = extractTokens(targetText).sort();
  if (sourceTokens.length !== targetTokens.length) return false;

  for (let index = 0; index < sourceTokens.length; index += 1) {
    if (sourceTokens[index] !== targetTokens[index]) return false;
  }

  return true;
}

function normalizeLocaleRules(
  locales: string[],
  inputRules?: TranslationWorkflowLocaleRule[],
): ResolvedTranslationWorkflowLocaleRule[] {
  const rulesInput = Array.isArray(inputRules) && inputRules.length > 0 ? inputRules : defaultLocaleRules;
  const normalized: ResolvedTranslationWorkflowLocaleRule[] = [];
  const seen = new Set<string>();

  rulesInput.forEach((rule) => {
    const locale = normalizeLocaleKey(rule.locale || '');
    if (!locale) return;

    const normalizedLocale = locale;
    if (seen.has(normalizedLocale)) return;
    seen.add(normalizedLocale);

    normalized.push({
      locale: normalizedLocale,
      label: (rule.label || locale).trim() || locale,
      minLengthRatio: clamp(Number(rule.minLengthRatio ?? 0.5), 0.1, 3),
      maxLengthRatio: clamp(Number(rule.maxLengthRatio ?? 1.8), 0.2, 4),
      requireDifferentFromSource: rule.requireDifferentFromSource !== false,
      preserveTokens: rule.preserveTokens !== false,
    });
  });

  locales.forEach((locale) => {
    const key = normalizeLocaleKey(locale);
    if (seen.has(key)) return;
    const fallback = defaultLocaleRules.find((rule) => key.startsWith(rule.locale));
    normalized.push(
      fallback
        ? { ...fallback, locale: key, label: locale }
        : {
            locale: key,
            label: locale,
            minLengthRatio: 0.5,
            maxLengthRatio: 1.8,
            requireDifferentFromSource: true,
            preserveTokens: true,
          },
    );
  });

  return normalized;
}

function normalizeOptions(raw: TranslationWorkflowPluginOptions = {}): ResolvedTranslationWorkflowOptions {
  const normalizeText = raw.normalizeText || defaultNormalizeText;
  const sourceLocale = sanitizeLocale(raw.sourceLocale || 'en-US');
  const targetLocale = sanitizeLocale(raw.targetLocale || 'fr-FR');

  const localeSet = new Set<string>([sourceLocale, targetLocale]);
  (Array.isArray(raw.locales) ? raw.locales : []).forEach((locale) => {
    if (typeof locale !== 'string') return;
    const normalized = sanitizeLocale(locale);
    if (normalized) localeSet.add(normalized);
  });

  const locales = Array.from(localeSet);
  const localeRules = normalizeLocaleRules(locales, raw.localeRules);

  return {
    sourceLocale,
    targetLocale,
    locales,
    localeRules,
    enableRealtime: raw.enableRealtime !== false,
    debounceMs: clamp(Number(raw.debounceMs ?? 260), 60, 2000),
    maxIssues: clamp(Number(raw.maxIssues ?? 120), 5, 1000),
    maxSegments: clamp(Number(raw.maxSegments ?? 600), 20, 3000),
    minSourceLengthForRatio: clamp(Number(raw.minSourceLengthForRatio ?? 8), 2, 100),
    sourceHtml: raw.sourceHtml || '',
    segmentSelector: (raw.segmentSelector || DEFAULT_SEGMENT_SELECTOR).trim() || DEFAULT_SEGMENT_SELECTOR,
    labels: {
      ...defaultLabels,
      ...(raw.labels || {}),
    },
    normalizeText,
  };
}

function toRawOptions(options: ResolvedTranslationWorkflowOptions): TranslationWorkflowPluginOptions {
  return {
    sourceLocale: options.sourceLocale,
    targetLocale: options.targetLocale,
    locales: [...options.locales],
    localeRules: options.localeRules.map((rule) => ({
      locale: rule.locale,
      label: rule.label,
      minLengthRatio: rule.minLengthRatio,
      maxLengthRatio: rule.maxLengthRatio,
      requireDifferentFromSource: rule.requireDifferentFromSource,
      preserveTokens: rule.preserveTokens,
    })),
    enableRealtime: options.enableRealtime,
    debounceMs: options.debounceMs,
    maxIssues: options.maxIssues,
    maxSegments: options.maxSegments,
    minSourceLengthForRatio: options.minSourceLengthForRatio,
    segmentSelector: options.segmentSelector,
    labels: { ...options.labels },
    normalizeText: options.normalizeText,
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
    const fromHost = resolveContentFromHost(host);
    if (fromHost) return fromHost;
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

function pruneDisconnectedEditors(): void {
  const editors = Array.from(trackedEditors);
  editors.forEach((editor) => {
    if (editor.isConnected) return;
    cleanupEditor(editor);
  });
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

  const explicit = consumeCommandEditorContext();
  if (explicit) return explicit;

  const selection = activeSelection();
  if (selection && selection.rangeCount > 0) {
    const fromSelection = getElementFromNode(selection.getRangeAt(0).startContainer)?.closest(
      EDITOR_CONTENT_SELECTOR,
    ) as HTMLElement | null;
    if (fromSelection) return fromSelection;
  }

  const active = document.activeElement as HTMLElement | null;
  if (active) {
    if (active.matches(EDITOR_CONTENT_SELECTOR)) return active;
    const fromActive = active.closest(EDITOR_CONTENT_SELECTOR) as HTMLElement | null;
    if (fromActive) return fromActive;
  }

  if (allowLastActive && lastActiveEditor && lastActiveEditor.isConnected) {
    return lastActiveEditor;
  }

  if (!allowFirstMatch) return null;
  const firstMatch = soleEditor(EDITOR_CONTENT_SELECTOR);
  return firstMatch instanceof HTMLElement ? firstMatch : null;
}

function resolveEditorFromKeyboardEvent(event: KeyboardEvent): HTMLElement | null {
  const target = event.target as HTMLElement | null;
  if (target) {
    const panel = target.closest(`.${PANEL_CLASS}`) as HTMLElement | null;
    if (panel) {
      const panelEntry = Array.from(panelByEditor.entries()).find(([, candidate]) => candidate === panel);
      if (panelEntry) return panelEntry[0];
    }

    const closest = target.closest(EDITOR_CONTENT_SELECTOR) as HTMLElement | null;
    if (closest) return closest;
  }

  const active = document.activeElement as HTMLElement | null;
  if (active) {
    const panel = active.closest(`.${PANEL_CLASS}`) as HTMLElement | null;
    if (panel) {
      const panelEntry = Array.from(panelByEditor.entries()).find(([, candidate]) => candidate === panel);
      if (panelEntry) return panelEntry[0];
    }

    const fromActive = active.closest(EDITOR_CONTENT_SELECTOR) as HTMLElement | null;
    if (fromActive) return fromActive;
  }

  return null;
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

function clearEditorDebounceTimer(editor: HTMLElement): void {
  const timer = debounceTimerByEditor.get(editor);
  if (typeof timer !== 'number') return;
  window.clearTimeout(timer);
  debounceTimerByEditor.delete(editor);
}

function getLocaleRule(options: ResolvedTranslationWorkflowOptions, locale: string): ResolvedTranslationWorkflowLocaleRule {
  const localeKey = normalizeLocaleKey(locale);
  const exact = options.localeRules.find((rule) => normalizeLocaleKey(rule.locale) === localeKey);
  if (exact) return exact;

  const prefix = localeKey.split('-')[0];
  const matchedByPrefix = options.localeRules.find((rule) => normalizeLocaleKey(rule.locale).split('-')[0] === prefix);
  if (matchedByPrefix) return matchedByPrefix;

  return {
    locale: localeKey,
    label: locale,
    minLengthRatio: 0.5,
    maxLengthRatio: 1.8,
    requireDifferentFromSource: true,
    preserveTokens: true,
  };
}

function isEditorReadonly(editor: HTMLElement): boolean {
  return editor.getAttribute('contenteditable') === 'false' || editor.getAttribute('data-readonly') === 'true';
}

function createIssue(
  type: TranslationWorkflowIssueType,
  severity: TranslationWorkflowIssueSeverity,
  message: string,
  payload: Partial<Omit<TranslationWorkflowIssue, 'id' | 'type' | 'severity' | 'message'>> = {},
): TranslationWorkflowIssue {
  issueSequence += 1;
  return {
    id: `translation-workflow-issue-${issueSequence}`,
    type,
    severity,
    message,
    ...payload,
  };
}

function applySegmentLockDom(segmentElement: HTMLElement, locked: boolean): void {
  if (locked) {
    if (!segmentElement.hasAttribute('data-translation-prev-contenteditable')) {
      segmentElement.setAttribute(
        'data-translation-prev-contenteditable',
        segmentElement.hasAttribute('contenteditable')
          ? segmentElement.getAttribute('contenteditable') || 'inherit'
          : 'inherit',
      );
    }

    segmentElement.setAttribute('data-translation-locked', 'true');
    segmentElement.setAttribute('contenteditable', 'false');
    segmentElement.setAttribute('aria-readonly', 'true');
    segmentElement.classList.add('rte-translation-segment-locked');
    return;
  }

  segmentElement.removeAttribute('data-translation-locked');
  segmentElement.removeAttribute('aria-readonly');
  segmentElement.classList.remove('rte-translation-segment-locked');

  // Restore what the segment had before it was locked. Defaulting to
  // contenteditable="true" would make an unlocked segment editable even inside a
  // read-only editor (or after teardown), so "no explicit value" means inherit.
  const previous = segmentElement.getAttribute('data-translation-prev-contenteditable');
  segmentElement.removeAttribute('data-translation-prev-contenteditable');
  if (previous === null || previous === 'inherit' || previous === '') {
    segmentElement.removeAttribute('contenteditable');
  } else {
    segmentElement.setAttribute('contenteditable', previous);
  }
}

function getSegmentElementById(editor: HTMLElement, segmentId: string): HTMLElement | null {
  return editor.querySelector(`[data-translation-segment-id="${escapeAttributeValue(segmentId)}"]`) as HTMLElement | null;
}

function getSegmentElementFromSelection(editor: HTMLElement): HTMLElement | null {
  const selection = activeSelection();
  if (!selection || selection.rangeCount === 0) return null;

  const startElement = getElementFromNode(selection.getRangeAt(0).startContainer);
  if (!startElement || !editor.contains(startElement)) return null;

  return startElement.closest('[data-translation-segment-id]') as HTMLElement | null;
}

function collectLeafSegmentNodes(editor: HTMLElement, selector: string): HTMLElement[] {
  const rawNodes = Array.from(editor.querySelectorAll(selector)) as HTMLElement[];
  if (rawNodes.length <= 1) return rawNodes;

  const nodeSet = new Set<HTMLElement>(rawNodes);
  return rawNodes.filter((node) => {
    let ancestor = node.parentElement;
    while (ancestor && ancestor !== editor) {
      if (nodeSet.has(ancestor as HTMLElement)) {
        return false;
      }
      ancestor = ancestor.parentElement;
    }
    return true;
  });
}

function resolveUniqueSegmentId(
  node: HTMLElement,
  seenSegmentIds: Set<string>,
  preferredId: string | null,
): string {
  let segmentId = (preferredId || '').trim();
  if (!segmentId || seenSegmentIds.has(segmentId)) {
    do {
      segmentId = `translation-segment-${segmentSequence++}`;
    } while (seenSegmentIds.has(segmentId));
    node.setAttribute('data-translation-segment-id', segmentId);
  }

  return segmentId;
}

function enforceLockedSegmentIntegrity(
  editor: HTMLElement,
  state: TranslationWorkflowEditorState,
): boolean {
  if (state.lockedSegmentIds.size === 0) return false;

  let changed = false;
  state.lockedSegmentIds.forEach((segmentId) => {
    const segmentElement = getSegmentElementById(editor, segmentId);
    if (segmentElement?.getAttribute('data-translation-locked') !== 'true') return;

    applySegmentLockDom(segmentElement, true);
    const lockedHtml = state.lockedHtmlBySegmentId.get(segmentId);
    if (typeof lockedHtml === 'string') {
      if (segmentElement.innerHTML !== lockedHtml) {
        segmentElement.innerHTML = lockedHtml;
        changed = true;
      }
      return;
    }

    state.lockedHtmlBySegmentId.set(segmentId, segmentElement.innerHTML);
  });

  return changed;
}

function extractSegments(
  editor: HTMLElement,
  options: ResolvedTranslationWorkflowOptions,
  state: TranslationWorkflowEditorState,
): TranslationWorkflowSegment[] {
  const nodes = collectLeafSegmentNodes(editor, options.segmentSelector);
  const segments: TranslationWorkflowSegment[] = [];
  const seenSegmentIds = new Set<string>();
  // The first time, and again when the whole document was replaced.
  const capture = !nodes.some((node) => state.sourceTextBySegmentId.has(node.getAttribute('data-translation-segment-id') || ''));
  const givenSource = capture && options.sourceHtml
    ? collectLeafSegmentNodes(parseHtmlInert(options.sourceHtml), options.segmentSelector).map((node) => options.normalizeText(node.textContent || ''))
    : null;

  for (let index = 0; index < nodes.length; index += 1) {
    if (segments.length >= options.maxSegments) break;

    const node = nodes[index];
    const segmentId = resolveUniqueSegmentId(node, seenSegmentIds, node.getAttribute('data-translation-segment-id'));

    // The document says what is locked, so undo and redo can change it.
    const locked = node.getAttribute('data-translation-locked') === 'true';
    if (!locked) state.lockedSegmentIds.delete(segmentId);

    if (locked) {
      state.lockedSegmentIds.add(segmentId);
      applySegmentLockDom(node, true);
      if (!state.lockedHtmlBySegmentId.has(segmentId)) {
        state.lockedHtmlBySegmentId.set(segmentId, node.innerHTML);
      } else {
        const lockedHtml = state.lockedHtmlBySegmentId.get(segmentId) || '';
        if (node.innerHTML !== lockedHtml) {
          node.innerHTML = lockedHtml;
        }
      }
    } else {
      state.lockedHtmlBySegmentId.delete(segmentId);
    }

    const text = options.normalizeText(node.textContent || '');
    if (capture) state.sourceTextBySegmentId.set(segmentId, givenSource ? givenSource[index] || '' : text);
    // A segment that was added later has no source to compare with.
    const sourceText = state.sourceTextBySegmentId.get(segmentId) || '';
    if (!text && !sourceText) continue;

    segments.push({
      id: segmentId,
      tagName: node.tagName.toLowerCase(),
      index: segments.length,
      text,
      sourceText,
      locked,
    });

    seenSegmentIds.add(segmentId);
  }

  Array.from(state.sourceTextBySegmentId.keys()).forEach((segmentId) => {
    if (!seenSegmentIds.has(segmentId)) {
      state.sourceTextBySegmentId.delete(segmentId);
    }
  });

  Array.from(state.lockedSegmentIds.keys()).forEach((segmentId) => {
    if (!seenSegmentIds.has(segmentId)) {
      state.lockedSegmentIds.delete(segmentId);
    }
  });
  Array.from(state.lockedHtmlBySegmentId.keys()).forEach((segmentId) => {
    if (!seenSegmentIds.has(segmentId) || !state.lockedSegmentIds.has(segmentId)) {
      state.lockedHtmlBySegmentId.delete(segmentId);
    }
  });

  if (!state.selectedSegmentId || !segments.some((segment) => segment.id === state.selectedSegmentId)) {
    state.selectedSegmentId = segments[0]?.id || null;
  }

  return segments;
}

function ensureState(editor: HTMLElement, options: ResolvedTranslationWorkflowOptions): TranslationWorkflowEditorState {
  if (!optionsByEditor.has(editor)) {
    optionsByEditor.set(editor, options);
  }

  let state = stateByEditor.get(editor);
  if (!state) {
    state = {
      sourceLocale: options.sourceLocale,
      targetLocale: options.targetLocale,
      selectedSegmentId: null,
      realtimeEnabled: options.enableRealtime,
      segments: [],
      issues: [],
      sourceTextBySegmentId: new Map<string, string>(),
      lockedSegmentIds: new Set<string>(),
      lockedHtmlBySegmentId: new Map<string, string>(),
      snapshot: '',
      lastRunAt: null,
    };
    stateByEditor.set(editor, state);
  }

  trackedEditors.add(editor);
  return state;
}

function cleanupEditor(editor: HTMLElement): void {
  clearEditorDebounceTimer(editor);

  const panel = panelByEditor.get(editor);
  if (panel) undockPanel(panel);
  panelByEditor.delete(editor);
  panelVisibleByEditor.delete(editor);

  const state = stateByEditor.get(editor);
  if (state) {
    state.lockedSegmentIds.forEach((segmentId) => {
      const segmentElement = getSegmentElementById(editor, segmentId);
      if (segmentElement) {
        applySegmentLockDom(segmentElement, false);
      }
    });
    state.lockedHtmlBySegmentId.clear();
  }

  optionsByEditor.delete(editor);
  rawOptionsByEditor.delete(editor);
  stateByEditor.delete(editor);
  trackedEditors.delete(editor);

  if (lastActiveEditor === editor) {
    lastActiveEditor = null;
  }
}

function isPanelVisible(editor: HTMLElement): boolean {
  return panelVisibleByEditor.get(editor) === true;
}

function setPanelLiveMessage(panel: HTMLElement, message: string): void {
  const live = panel.querySelector<HTMLElement>('.rte-translation-live');
  if (live) live.textContent = message;
}

function getValidationSnapshotKey(editor: HTMLElement, state: TranslationWorkflowEditorState): string {
  return `${editor.innerHTML}::${state.sourceLocale}::${state.targetLocale}::${Array.from(state.lockedSegmentIds)
    .sort()
    .join('|')}`;
}

function validateSegments(
  segments: TranslationWorkflowSegment[],
  state: TranslationWorkflowEditorState,
  options: ResolvedTranslationWorkflowOptions,
): TranslationWorkflowIssue[] {
  const issues: TranslationWorkflowIssue[] = [];
  const rule = getLocaleRule(options, state.targetLocale);

  for (let index = 0; index < segments.length; index += 1) {
    if (issues.length >= options.maxIssues) break;

    const segment = segments[index];
    const sourceText = options.normalizeText(segment.sourceText || '');
    const targetText = options.normalizeText(segment.text || '');

    if (!targetText) {
      issues.push(
        createIssue('missing-target', 'error', options.labels.missingTargetMessage, {
          segmentId: segment.id,
          sourceText,
          targetText,
          suggestion: 'Write the translation of this part.',
        }),
      );
      continue;
    }

    if (rule.preserveTokens && sourceText && !hasSameTokens(sourceText, targetText)) {
      issues.push(
        createIssue('token-mismatch', 'error', options.labels.tokenMismatchMessage, {
          segmentId: segment.id,
          sourceText,
          targetText,
          suggestion: 'Keep every placeholder exactly as it is in the original, such as {{name}} or %ID%.',
        }),
      );
      if (issues.length >= options.maxIssues) break;
    }

    if (rule.requireDifferentFromSource && sourceText && options.normalizeText(sourceText) === options.normalizeText(targetText)) {
      issues.push(
        createIssue('untranslated', 'warning', options.labels.untranslatedMessage, {
          segmentId: segment.id,
          sourceText,
          targetText,
          suggestion: 'Translate it, or leave it if it should stay the same, such as a name.',
        }),
      );
      if (issues.length >= options.maxIssues) break;
    }

    if (sourceText.length >= options.minSourceLengthForRatio) {
      const ratio = targetText.length / Math.max(1, sourceText.length);
      if (ratio < rule.minLengthRatio || ratio > rule.maxLengthRatio) {
        issues.push(
          createIssue('length-out-of-range', 'warning', options.labels.lengthOutOfRangeMessage, {
            segmentId: segment.id,
            sourceText,
            targetText,
            suggestion: `It has ${Math.round(ratio * 100)}% of the original\'s length. ${Math.round(rule.minLengthRatio * 100)}% to ${Math.round(rule.maxLengthRatio * 100)}% is usual.`,
          }),
        );
      }
    }
  }

  return issues;
}

function getRuntimeStateSnapshot(editor: HTMLElement): TranslationWorkflowRuntimeState {
  const options = optionsByEditor.get(editor) || fallbackOptions;
  const state = stateByEditor.get(editor);

  return {
    sourceLocale: state?.sourceLocale || options?.sourceLocale || 'en-US',
    targetLocale: state?.targetLocale || options?.targetLocale || 'fr-FR',
    realtimeEnabled: state?.realtimeEnabled === true,
    selectedSegmentId: state?.selectedSegmentId || null,
    segmentCount: state?.segments.length || 0,
    lockedSegmentCount: state ? state.segments.filter((segment) => segment.locked).length : 0,
    issues: state?.issues ? state.issues.map((issue) => ({ ...issue })) : [],
    segments:
      state?.segments.map((segment) => ({
        id: segment.id,
        tagName: segment.tagName,
        index: segment.index,
        sourceLength: segment.sourceText.length,
        targetLength: segment.text.length,
        locked: segment.locked,
      })) || [],
    lastRunAt: state?.lastRunAt || null,
  };
}

function updateToolbarState(editor: HTMLElement): void {
  const state = stateByEditor.get(editor);
  const selectedSegment =
    state && state.selectedSegmentId ? state.segments.find((segment) => segment.id === state.selectedSegmentId) : null;

  setCommandButtonActiveState(editor, 'toggleTranslationWorkflowPanel', isPanelVisible(editor));
  setCommandButtonActiveState(editor, 'toggleTranslationRealtime', state?.realtimeEnabled === true);
  setCommandButtonActiveState(editor, 'toggleTranslationSegmentLock', selectedSegment?.locked === true);
}

function focusSegmentInEditor(editor: HTMLElement, segmentId: string): void {
  const segmentElement = getSegmentElementById(editor, segmentId);
  if (!segmentElement) return;

  revealFromPanel(panelByEditor.get(editor), segmentElement);

  const selection = activeSelection();
  if (!selection || typeof document.createRange !== 'function') return;

  try {
    const range = document.createRange();
    range.selectNodeContents(segmentElement);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
    editor.focus({ preventScroll: true });
  } catch {
    // Ignore selection errors.
  }
}

function refreshPanel(editor: HTMLElement): void {
  const panel = panelByEditor.get(editor);
  if (!panel) return;

  const options = optionsByEditor.get(editor) || fallbackOptions;
  if (!options) return;

  const state = ensureState(editor, options);

  const sourceLabel = panel.querySelector<HTMLElement>('.rte-translation-source-label');
  if (sourceLabel) sourceLabel.textContent = options.labels.sourceLocaleLabel;

  const targetLabel = panel.querySelector<HTMLElement>('.rte-translation-target-label');
  if (targetLabel) targetLabel.textContent = options.labels.targetLocaleLabel;

  const sourceSelect = panel.querySelector<HTMLSelectElement>('[data-field="source-locale"]');
  const targetSelect = panel.querySelector<HTMLSelectElement>('[data-field="target-locale"]');
  const localeOptions = options.locales
    .map((locale) => `<option value="${escapeHtml(locale)}">${escapeHtml(localeName(locale))}</option>`)
    .join('');

  if (sourceSelect) {
    sourceSelect.innerHTML = localeOptions;
    sourceSelect.value = state.sourceLocale;
  }

  if (targetSelect) {
    targetSelect.innerHTML = localeOptions;
    targetSelect.value = state.targetLocale;
  }

  const summary = panel.querySelector<HTMLElement>('.rte-translation-summary');
  if (summary) {
    const prefix = options.labels.summaryPrefix ? `${options.labels.summaryPrefix}: ` : '';
    summary.textContent = `${prefix}${issueSummary(state.issues.map((issue) => issue.severity))}.`;
  }

  const helper = panel.querySelector<HTMLElement>('.rte-translation-helper');
  if (helper) {
    helper.textContent = options.labels.helperText;
    helper.hidden = !options.labels.helperText;
  }

  const shortcut = panel.querySelector<HTMLElement>('.rte-translation-shortcut');
  if (shortcut) {
    shortcut.textContent = options.labels.shortcutText;
    shortcut.hidden = !options.labels.shortcutText;
  }

  const validateButton = panel.querySelector<HTMLButtonElement>('[data-action="run-validation"]');
  if (validateButton) validateButton.textContent = options.labels.validateText;

  const captureButton = panel.querySelector<HTMLButtonElement>('[data-action="capture-source"]');
  if (captureButton) captureButton.textContent = options.labels.captureSourceText;

  setSwitch(
    panel.querySelector<HTMLElement>('[data-action="toggle-realtime"]'),
    state.realtimeEnabled,
    state.realtimeEnabled ? options.labels.realtimeOnText : options.labels.realtimeOffText,
  );

  const issueList = panel.querySelector<HTMLElement>('.rte-translation-issues');
  const noIssues = panel.querySelector<HTMLElement>('.rte-translation-empty');
  if (issueList) {
    issueList.setAttribute('aria-label', options.labels.issuesLabel);
    if (state.issues.length === 0) {
      issueList.innerHTML = '';
      if (noIssues) {
        noIssues.hidden = false;
        noIssues.innerHTML = `${UI_ICONS.check}<strong>${escapeHtml(options.labels.noIssuesText)}</strong>`;
      }
    } else {
      if (noIssues) noIssues.hidden = true;
      keepPanelFocus(panel, () => { issueList.innerHTML = state.issues
        .map(
          (issue) => `
            <li class="rte-translation-issue rte-ui-card" role="listitem">
              <button type="button" class="rte-ui-card-button" data-action="select-segment" data-segment-id="${escapeHtml(issue.segmentId || '')}" title="Show in the text">
                ${severityIcon(issue.severity)}
                <span>
                  <span class="rte-translation-issue-message">${escapeHtml(issue.message)}</span>
                  ${issue.targetText || issue.sourceText ? `<br><span class="rte-ui-meta">${escapeHtml(truncateText(issue.targetText || issue.sourceText || '', 70))}</span>` : ''}
                </span>
              </button>
              ${issue.suggestion ? `<div class="rte-ui-card-more"><p>${escapeHtml(issue.suggestion)}</p></div>` : ''}
            </li>
          `,
        )
        .join(''); });
    }
  }

  const segmentsList = panel.querySelector<HTMLElement>('.rte-translation-segments');
  if (segmentsList) {
    segmentsList.setAttribute('aria-label', options.labels.segmentsLabel);
    // The buttons inside hold the focus; rebuilding the list must not drop it.
    keepPanelFocus(panel, () => { segmentsList.innerHTML = state.segments
      .map((segment) => {
        const selected = segment.id === state.selectedSegmentId;
        const lockLabel = segment.locked ? options.labels.unlockSegmentAriaLabel : options.labels.lockSegmentAriaLabel;
        const text = segment.text || segment.sourceText;
        return `
          <li class="rte-translation-segment-item rte-ui-card${selected ? ' active' : ''}" data-segment-id="${escapeHtml(segment.id)}">
            <div class="rte-ui-row" style="flex-wrap: nowrap; gap: 0; padding-right: 6px;">
              <button type="button" class="rte-translation-segment-select rte-ui-card-button" data-action="select-segment"${
                selected ? ' aria-current="true"' : ''
              } data-segment-id="${escapeHtml(segment.id)}">
                <span>
                  <span class="rte-translation-segment-meta rte-ui-meta">${partName(segment.tagName)}</span><br>
                  <span class="rte-translation-segment-text">${escapeHtml(truncateText(text, 110))}</span>
                </span>
              </button>
              <button type="button" class="rte-translation-segment-lock rte-ui-icon-button" data-action="toggle-lock" data-segment-id="${escapeHtml(
                segment.id,
              )}" aria-label="${escapeHtml(lockLabel)}" title="${escapeHtml(lockLabel)}" aria-pressed="${segment.locked ? 'true' : 'false'}"${
                segment.locked ? ' style="color: var(--rte-ui-accent-line);"' : ''
              }>${segment.locked ? UI_ICONS.lock : UI_ICONS.unlock}</button>
            </div>
            ${
              selected && segment.sourceText && segment.sourceText !== segment.text
                ? `<div class="rte-ui-card-more" style="padding-left: 12px;"><p class="rte-translation-source-preview">${escapeHtml(options.labels.sourcePreviewLabel)}: ${escapeHtml(segment.sourceText)}</p></div>`
                : ''
            }
          </li>
        `;
      })
      .join(''); });
  }


}

function scheduleRealtimeValidation(editor: HTMLElement): void {
  const options = optionsByEditor.get(editor) || fallbackOptions;
  if (!options) return;

  clearEditorDebounceTimer(editor);
  const timer = window.setTimeout(whilePageLives(() => {
    debounceTimerByEditor.delete(editor);
    runValidation(editor, 'realtime', false);
  }), options.debounceMs);

  debounceTimerByEditor.set(editor, timer);
}

function runValidation(editor: HTMLElement, reason: string, force: boolean): TranslationWorkflowIssue[] {
  const options = optionsByEditor.get(editor) || fallbackOptions;
  if (!options) return [];

  const state = ensureState(editor, options);
  const hadLockedRestore = enforceLockedSegmentIntegrity(editor, state);
  state.segments = extractSegments(editor, options, state);

  const snapshot = getValidationSnapshotKey(editor, state);
  if (!force && state.snapshot === snapshot) {
    return state.issues;
  }

  state.issues = validateSegments(state.segments, state, options);
  state.lastRunAt = new Date().toISOString();
  state.snapshot = snapshot;

  refreshPanel(editor);
  updateToolbarState(editor);

  editor.dispatchEvent(
    new CustomEvent('editora:translation-workflow-validation', {
      bubbles: true,
      detail: {
        reason,
        state: getRuntimeStateSnapshot(editor),
      },
    }),
  );

  const panel = panelByEditor.get(editor);
  if (panel) {
    if (hadLockedRestore) {
      setPanelLiveMessage(panel, options.labels.readonlySegmentMessage);
      return state.issues;
    }
    setPanelLiveMessage(
      panel,
      state.issues.length === 0
        ? options.labels.noIssuesText
        : `${issueSummary(state.issues.map((issue) => issue.severity))}.`,
    );
  }

  return state.issues;
}

function captureSourceSnapshot(editor: HTMLElement): boolean {
  const options = optionsByEditor.get(editor) || fallbackOptions;
  if (!options) return false;

  const state = ensureState(editor, options);
  const segments = extractSegments(editor, options, state);
  segments.forEach((segment) => {
    state.sourceTextBySegmentId.set(segment.id, segment.text);
  });

  state.snapshot = '';
  runValidation(editor, 'capture-source', true);

  const panel = panelByEditor.get(editor);
  if (panel) {
    setPanelLiveMessage(panel, options.labels.sourceCapturedMessage);
  }

  editor.dispatchEvent(
    new CustomEvent('editora:translation-source-captured', {
      bubbles: true,
      detail: {
        sourceLocale: state.sourceLocale,
        segmentCount: segments.length,
      },
    }),
  );

  return true;
}

function setSegmentLock(editor: HTMLElement, segmentId?: string, explicit?: boolean): boolean {
  if (isEditorReadonly(editor)) return false;
  const options = optionsByEditor.get(editor) || fallbackOptions;
  if (!options) return false;

  const state = ensureState(editor, options);
  state.segments = extractSegments(editor, options, state);

  const selectedBySelection = getSegmentElementFromSelection(editor)?.getAttribute('data-translation-segment-id') || null;
  const targetId =
    segmentId || selectedBySelection || state.selectedSegmentId || state.segments[0]?.id || null;
  if (!targetId) return false;

  const segmentElement = getSegmentElementById(editor, targetId);
  if (!segmentElement) return false;

  const beforeHTML = editor.innerHTML;
  const nextLocked = typeof explicit === 'boolean' ? explicit : !state.lockedSegmentIds.has(targetId);

  if (nextLocked) {
    state.lockedSegmentIds.add(targetId);
    state.lockedHtmlBySegmentId.set(targetId, segmentElement.innerHTML);
  } else {
    state.lockedSegmentIds.delete(targetId);
    state.lockedHtmlBySegmentId.delete(targetId);
  }

  applySegmentLockDom(segmentElement, nextLocked);
  recordDomHistory(editor, beforeHTML);
  editor.dispatchEvent(new Event('input', { bubbles: true }));
  state.selectedSegmentId = targetId;
  state.snapshot = '';

  runValidation(editor, 'lock-segment', true);

  editor.dispatchEvent(
    new CustomEvent('editora:translation-segment-lock', {
      bubbles: true,
      detail: {
        segmentId: targetId,
        locked: nextLocked,
      },
    }),
  );

  return true;
}

function toggleRealtime(editor: HTMLElement, explicit?: boolean): boolean {
  const options = optionsByEditor.get(editor) || fallbackOptions;
  if (!options) return false;

  const state = ensureState(editor, options);
  const next = typeof explicit === 'boolean' ? explicit : !state.realtimeEnabled;
  state.realtimeEnabled = next;

  if (next) {
    scheduleRealtimeValidation(editor);
  } else {
    clearEditorDebounceTimer(editor);
  }

  refreshPanel(editor);
  updateToolbarState(editor);
  return true;
}

function setSelectedSegment(editor: HTMLElement, segmentId: string, focusEditor = true): boolean {
  const options = optionsByEditor.get(editor) || fallbackOptions;
  if (!options) return false;

  const state = ensureState(editor, options);
  state.segments = extractSegments(editor, options, state);

  if (!state.segments.some((segment) => segment.id === segmentId)) return false;
  state.selectedSegmentId = segmentId;

  refreshPanel(editor);
  updateToolbarState(editor);

  if (focusEditor) {
    focusSegmentInEditor(editor, segmentId);
  }

  return true;
}

function moveSelectedSegment(editor: HTMLElement, direction: 1 | -1 | 'start' | 'end'): boolean {
  const options = optionsByEditor.get(editor) || fallbackOptions;
  if (!options) return false;

  const state = ensureState(editor, options);
  state.segments = extractSegments(editor, options, state);

  if (state.segments.length === 0) return false;

  const currentIndex = Math.max(
    0,
    state.segments.findIndex((segment) => segment.id === state.selectedSegmentId),
  );

  let nextIndex = currentIndex;
  if (direction === 'start') nextIndex = 0;
  else if (direction === 'end') nextIndex = state.segments.length - 1;
  else nextIndex = clamp(currentIndex + direction, 0, state.segments.length - 1);

  const nextSegment = state.segments[nextIndex];
  if (!nextSegment) return false;
  return setSelectedSegment(editor, nextSegment.id, true);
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
  const panel = ensurePanel(editor);

  const { labels } = optionsByEditor.get(editor) || fallbackOptions || normalizeOptions();
  dockPanel({
    editor,
    panel,
    title: labels.panelTitle,
    closeLabel: `${labels.closeText} ${labels.panelTitle}`,
    onHidden: () => {
      panelVisibleByEditor.set(editor, false);
      updateToolbarState(editor);
    },
  });
  panelVisibleByEditor.set(editor, true);

  runValidation(editor, 'panel-open', false);
  refreshPanel(editor);
  updateToolbarState(editor);

  const localeSelect = panel.querySelector<HTMLSelectElement>('[data-field="target-locale"]');
  localeSelect?.focus();
}

function togglePanel(editor: HTMLElement, explicit?: boolean): boolean {
  const visible = isPanelVisible(editor);
  const nextVisible = typeof explicit === 'boolean' ? explicit : !visible;

  if (nextVisible) showPanel(editor);
  else hidePanel(editor, false);

  return true;
}

function getKeyboardEventKey(event: KeyboardEvent): string {
  return typeof event.key === 'string' ? event.key.toLowerCase() : '';
}

function isTogglePanelShortcut(event: KeyboardEvent): boolean {
  const key = getKeyboardEventKey(event);
  return (event.metaKey || event.ctrlKey) && event.altKey && event.shiftKey && key === 'l';
}

function isToggleLockShortcut(event: KeyboardEvent): boolean {
  const key = getKeyboardEventKey(event);
  return (event.metaKey || event.ctrlKey) && event.altKey && event.shiftKey && key === 'k';
}

function isEditableKey(event: KeyboardEvent): boolean {
  if (event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) return true;
  return event.key === 'Backspace' || event.key === 'Delete' || event.key === 'Enter';
}

function getLockedSegmentFromTarget(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof HTMLElement)) return null;
  const segment = target.closest('[data-translation-locked="true"]') as HTMLElement | null;
  return segment;
}

/** A selection that runs over a locked segment would delete it, or part of it, with the rest. */
function changesLockedSegment(editor: HTMLElement, event: Event): boolean {
  const locked = Array.from(editor.querySelectorAll('[data-translation-locked="true"]'));
  if (locked.length === 0) return false;
  const targets = (event as InputEvent).getTargetRanges?.() ?? [];
  const selection = activeSelection();
  const ranges = targets.length > 0
    ? targets.map((target) => {
        const range = document.createRange();
        range.setStart(target.startContainer, target.startOffset);
        range.setEnd(target.endContainer, target.endOffset);
        return range;
      })
    : selection?.rangeCount ? [selection.getRangeAt(0)] : [];
  return ranges.map(meantRange).some((range) => !range.collapsed && locked.some((segment) => range.intersectsNode(segment)));
}

function ensurePanel(editor: HTMLElement): HTMLElement {
  const existing = panelByEditor.get(editor);
  if (existing) return existing;

  const options = optionsByEditor.get(editor) || fallbackOptions || normalizeOptions();
  ensureState(editor, options);

  const panelId = `rte-translation-workflow-panel-${panelSequence++}`;
  const sourceSelectId = `${panelId}-source`;
  const targetSelectId = `${panelId}-target`;

  const panel = document.createElement('section');
  panel.className = PANEL_CLASS;
  panel.id = panelId;

  panel.innerHTML = `
    <div class="rte-translation-body rte-ui-stack">
      <div class="rte-ui-columns">
        <div class="rte-ui-field">
          <label class="rte-translation-source-label" for="${escapeHtml(sourceSelectId)}"></label>
          <select id="${escapeHtml(sourceSelectId)}" class="rte-ui-input" data-field="source-locale"></select>
        </div>
        <div class="rte-ui-field">
          <label class="rte-translation-target-label" for="${escapeHtml(targetSelectId)}"></label>
          <select id="${escapeHtml(targetSelectId)}" class="rte-ui-input" data-field="target-locale"></select>
        </div>
      </div>
      <p class="rte-translation-helper rte-ui-help"></p>
      <button type="button" class="rte-ui-button" data-action="capture-source"></button>
      <h4 class="rte-ui-heading">${escapeHtml(options.labels.issuesLabel)}</h4>
      <p class="rte-translation-summary rte-ui-summary"></p>
      <ul class="rte-translation-issues rte-ui-list" role="list" aria-label="${escapeHtml(options.labels.issuesLabel)}"></ul>
      <p class="rte-translation-empty rte-ui-empty" style="margin: 0;" hidden></p>
      <button type="button" class="rte-ui-button" data-action="run-validation"></button>
      <button type="button" data-action="toggle-realtime"></button>
      <h4 class="rte-ui-heading">${escapeHtml(options.labels.segmentsLabel)}</h4>
      <ul class="rte-translation-segments rte-ui-list" role="list" aria-label="${escapeHtml(options.labels.segmentsLabel)}"></ul>
      <p class="rte-translation-shortcut rte-ui-help" hidden></p>
      <div class="rte-translation-live rte-ui-sr" aria-live="polite" aria-atomic="true"></div>
    </div>
  `;

  panel.addEventListener('click', (event) => {
    const target = event.target as HTMLElement | null;
    if (!target) return;

    const actionEl = target.closest<HTMLElement>('[data-action]');
    if (!actionEl) return;

    const action = actionEl.getAttribute('data-action');
    if (action === 'run-validation') {
      runValidation(editor, 'panel-button', true);
      return;
    }

    if (action === 'capture-source') {
      captureSourceSnapshot(editor);
      return;
    }

    if (action === 'toggle-realtime') {
      toggleRealtime(editor);
      return;
    }

    if (action === 'select-segment') {
      const segmentId = actionEl.getAttribute('data-segment-id') || '';
      if (segmentId) {
        setSelectedSegment(editor, segmentId, true);
      }
      return;
    }

    if (action === 'toggle-lock') {
      const segmentId = actionEl.getAttribute('data-segment-id') || '';
      if (segmentId) {
        setSegmentLock(editor, segmentId);
      }
    }
  });

  panel.addEventListener('change', (event) => {
    const target = event.target as HTMLElement | null;
    if (!(target instanceof HTMLSelectElement)) return;

    const optionsEntry = optionsByEditor.get(editor) || fallbackOptions;
    if (!optionsEntry) return;

    const state = ensureState(editor, optionsEntry);

    if (target.getAttribute('data-field') === 'source-locale') {
      state.sourceLocale = sanitizeLocale(target.value);
      state.snapshot = '';
      runValidation(editor, 'source-locale-change', true);
      return;
    }

    if (target.getAttribute('data-field') === 'target-locale') {
      state.targetLocale = sanitizeLocale(target.value);
      state.snapshot = '';
      runValidation(editor, 'target-locale-change', true);
    }
  });

  panel.addEventListener('keydown', (event) => {
    const target = event.target as HTMLElement | null;

    if (!target?.closest('.rte-translation-segments') || !NAVIGATION_KEYS.has(event.key)) return;

    event.preventDefault();
    if (event.key === 'ArrowUp') moveSelectedSegment(editor, -1);
    else if (event.key === 'ArrowDown') moveSelectedSegment(editor, 1);
    else if (event.key === 'Home') moveSelectedSegment(editor, 'start');
    else if (event.key === 'End') moveSelectedSegment(editor, 'end');
  });

  panelByEditor.set(editor, panel);
  panelVisibleByEditor.set(editor, false);

  refreshPanel(editor);
  return panel;
}

function bindGlobalHandlers(options: ResolvedTranslationWorkflowOptions): void {
  fallbackOptions = options;

  if (!globalFocusInHandler) {
    globalFocusInHandler = (event: FocusEvent) => {
      pruneDisconnectedEditors();

      const target = event.target as HTMLElement | null;
      const editor = target?.closest(EDITOR_CONTENT_SELECTOR) as HTMLElement | null;
      if (!editor) return;
      if (!optionsByEditor.owns(editor)) return;

      const resolved = optionsByEditor.get(editor) || options;
      const state = ensureState(editor, resolved);
      optionsByEditor.set(editor, resolved);
      lastActiveEditor = editor;

      const selectionSegment = getSegmentElementFromSelection(editor)?.getAttribute('data-translation-segment-id') || null;
      if (selectionSegment) {
        state.selectedSegmentId = selectionSegment;
      }

      updateToolbarState(editor);

      const panel = panelByEditor.get(editor);
      if (panel) {
        refreshPanel(editor);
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

      const resolved = optionsByEditor.get(editor) || fallbackOptions;
      if (!resolved) return;

      const state = ensureState(editor, resolved);
      const restoredLockedContent = enforceLockedSegmentIntegrity(editor, state);
      state.segments = extractSegments(editor, resolved, state);

      if (!state.realtimeEnabled) {
        if (restoredLockedContent) {
          const panel = panelByEditor.get(editor);
          if (panel) {
            setPanelLiveMessage(panel, resolved.labels.readonlySegmentMessage);
          }
        }
        refreshPanel(editor);
        updateToolbarState(editor);
        return;
      }

      scheduleRealtimeValidation(editor);
    };

    document.addEventListener('input', globalInputHandler, true);
  }

  if (!globalBeforeInputHandler) {
    globalBeforeInputHandler = (event: Event) => {
      if (/^history/.test((event as InputEvent).inputType || '')) return;
      const target = event.target as HTMLElement | null;
      const editor = target?.closest(EDITOR_CONTENT_SELECTOR) as HTMLElement | null;
      if (!editor) return;
      if (!optionsByEditor.owns(editor)) return;

      if (!getLockedSegmentFromTarget(target) && !changesLockedSegment(editor, event)) return;

      event.preventDefault();
      event.stopPropagation();
      const panel = panelByEditor.get(editor);
      const optionsEntry = optionsByEditor.get(editor) || fallbackOptions;
      if (panel && optionsEntry) {
        setPanelLiveMessage(panel, optionsEntry.labels.readonlySegmentMessage);
      }
    };

    ['beforeinput', 'paste', 'cut'].forEach((type) => document.addEventListener(type, globalBeforeInputHandler!, true));
  }

  if (!globalKeydownHandler) {
    globalKeydownHandler = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;

      const target = event.target as HTMLElement | null;
      const targetPanel = target?.closest(`.${PANEL_CLASS}`) as HTMLElement | null;
      if (targetPanel && event.key !== 'Escape' && !NAVIGATION_KEYS.has(event.key)) return;

      const isEscape = event.key === 'Escape';
      // Mod+Alt+Shift+L opens the panel, K locks a segment. Validate is in the panel and the toolbar: its key (V)
      // opens the smart paste panel.
      const toggleShortcut = isTogglePanelShortcut(event);
      const lockShortcut = isToggleLockShortcut(event);
      const lockedSegment = getLockedSegmentFromTarget(target);

      // Avoid touching editor DOM on unrelated keydown events (especially Enter),
      // so native list behavior remains stable.
      if (!isEscape && !toggleShortcut && !lockShortcut && !lockedSegment) {
        return;
      }

      const editor = resolveEditorFromKeyboardEvent(event);
      if (!editor) return;
      if (!optionsByEditor.owns(editor)) return;

      const resolved = optionsByEditor.get(editor) || fallbackOptions || options;
      ensureState(editor, resolved);
      optionsByEditor.set(editor, resolved);
      lastActiveEditor = editor;

      if (isEscape && isPanelVisible(editor)) {
        event.preventDefault();
        hidePanel(editor, true);
        return;
      }

      if (lockedSegment && editor.contains(lockedSegment) && isEditableKey(event)) {
        event.preventDefault();
        const panel = panelByEditor.get(editor);
        if (panel) setPanelLiveMessage(panel, resolved.labels.readonlySegmentMessage);
        return;
      }

      if (toggleShortcut) {
        event.preventDefault();
        event.stopPropagation();
        togglePanel(editor);
        return;
      }

      if (lockShortcut) {
        event.preventDefault();
        event.stopPropagation();
        setSegmentLock(editor);
      }
    };

    document.addEventListener('keydown', globalKeydownHandler, true);
  }

  if (!globalMutationObserver && typeof MutationObserver !== 'undefined' && document.body) {
    globalMutationObserver = new MutationObserver((records) => {
      if (mutationTouchesEditorRemoval(records)) {
        pruneDisconnectedEditors();
      }

      const hasContentMutation = records.some((record) => {
        if (record.type === 'characterData') return true;
        return record.type === 'childList' && (record.addedNodes.length > 0 || record.removedNodes.length > 0);
      });
      if (!hasContentMutation) return;

      trackedEditors.forEach((editor) => {
        const state = stateByEditor.get(editor);
        if (!state || state.lockedSegmentIds.size === 0) return;

        const restored = enforceLockedSegmentIntegrity(editor, state);
        if (!restored) return;

        state.snapshot = '';
        const optionsEntry = optionsByEditor.get(editor) || fallbackOptions;
        const panel = panelByEditor.get(editor);
        if (panel && optionsEntry) {
          setPanelLiveMessage(panel, optionsEntry.labels.readonlySegmentMessage);
        }

        if (optionsEntry) {
          state.segments = extractSegments(editor, optionsEntry, state);
          refreshPanel(editor);
          updateToolbarState(editor);
        }
      });
    });

    globalMutationObserver.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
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

  if (globalBeforeInputHandler) {
    ['beforeinput', 'paste', 'cut'].forEach((type) => document.removeEventListener(type, globalBeforeInputHandler!, true));
    globalBeforeInputHandler = null;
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

  const editors = Array.from(trackedEditors);
  editors.forEach((editor) => cleanupEditor(editor));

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
      border: 1px solid #cbd5e1;
      border-radius: 4px;
      background: #ffffff;
    }

    .rte-toolbar-group-items.${TOOLBAR_GROUP_CLASS} .rte-toolbar-button,
    .editora-toolbar-group-items.${TOOLBAR_GROUP_CLASS} .editora-toolbar-button,
    .rte-toolbar-group-items.${LEGACY_TOOLBAR_GROUP_CLASS} .rte-toolbar-button,
    .editora-toolbar-group-items.${LEGACY_TOOLBAR_GROUP_CLASS} .editora-toolbar-button {
      border: none;
      border-right: 1px solid #cbd5e1;
      border-radius: 0;
    }

    .rte-toolbar-group-items.${TOOLBAR_GROUP_CLASS} .rte-toolbar-item:last-child .rte-toolbar-button,
    .editora-toolbar-group-items.${TOOLBAR_GROUP_CLASS} .editora-toolbar-item:last-child .editora-toolbar-button,
    .rte-toolbar-group-items.${LEGACY_TOOLBAR_GROUP_CLASS} .rte-toolbar-item:last-child .rte-toolbar-button,
    .editora-toolbar-group-items.${LEGACY_TOOLBAR_GROUP_CLASS} .editora-toolbar-item:last-child .editora-toolbar-button {
      border-right: none;
    }

    ${DARK_THEME_SELECTOR} .rte-toolbar-group-items.${TOOLBAR_GROUP_CLASS},
    ${DARK_THEME_SELECTOR} .editora-toolbar-group-items.${TOOLBAR_GROUP_CLASS},
    ${DARK_THEME_SELECTOR} .rte-toolbar-group-items.${LEGACY_TOOLBAR_GROUP_CLASS},
    ${DARK_THEME_SELECTOR} .editora-toolbar-group-items.${LEGACY_TOOLBAR_GROUP_CLASS} {
      border-color: #566275;
    }
    .rte-toolbar-button[data-command="toggleTranslationWorkflowPanel"].active,
    .editora-toolbar-button[data-command="toggleTranslationWorkflowPanel"].active,
    .rte-toolbar-button[data-command="toggleTranslationSegmentLock"].active,
    .editora-toolbar-button[data-command="toggleTranslationSegmentLock"].active, 
    .rte-toolbar-button[data-command="toggleTranslationRealtime"].active,
    .editora-toolbar-button[data-command="toggleTranslationRealtime"].active {
      background: #ccc;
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

    ${DARK_THEME_SELECTOR} .rte-toolbar-button[data-command="toggleTranslationWorkflowPanel"].active,
    ${DARK_THEME_SELECTOR} .editora-toolbar-button[data-command="toggleTranslationWorkflowPanel"].active,
    ${DARK_THEME_SELECTOR} .rte-toolbar-button[data-command="toggleTranslationSegmentLock"].active,
    ${DARK_THEME_SELECTOR} .editora-toolbar-button[data-command="toggleTranslationSegmentLock"].active, 
    ${DARK_THEME_SELECTOR} .rte-toolbar-button[data-command="toggleTranslationRealtime"].active,
    ${DARK_THEME_SELECTOR} .editora-toolbar-button[data-command="toggleTranslationRealtime"].active {
      background: linear-gradient(180deg, #5eaaf6 0%, #4a95de 100%);
    }

    [data-translation-locked="true"].rte-translation-segment-locked {
      outline: 2px dashed rgba(245, 158, 11, 0.65);
      outline-offset: 2px;
      background: rgba(255, 251, 235, 0.8);
      border-radius: 4px;
    }

    ${DARK_THEME_SELECTOR} [data-translation-locked="true"].rte-translation-segment-locked {
      outline-color: rgba(245, 158, 11, 0.75);
      background: rgba(120, 53, 15, 0.22);
    }
  `;

  document.head.appendChild(style);
}

export const TranslationWorkflowPlugin = (rawOptions: TranslationWorkflowPluginOptions = {}): Plugin => {
  const options = normalizeOptions(rawOptions);
  const instanceEditors = new Set<HTMLElement>();

  ensureStylesInjected();

  const plugin: Plugin = {
    name: 'translationWorkflow',

    toolbar: [
      {
        id: 'translationWorkflowGroup',
        label: 'Translation Workflow',
        type: 'group',
        command: 'translationWorkflow',
        items: [
          {
            id: 'toggleTranslationWorkflowPanel',
            label: 'Translation',
            command: 'toggleTranslationWorkflowPanel',
            shortcut: 'Mod-Alt-Shift-l',
            icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" focusable="false" aria-hidden="true"><path d="M4 6.5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H8l-4 3V6.5Z" stroke="currentColor" stroke-width="1.6"/><path d="M20 17.5a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-1.5" stroke="currentColor" stroke-width="1.6"/><path d="m13 8 2 2m0 0 2-2m-2 2V4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
          },
          {
            id: 'runTranslationLocaleValidation',
            label: 'Check Translation',
            command: 'runTranslationLocaleValidation',
            icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" focusable="false" aria-hidden="true"><rect x="4.5" y="4" width="12" height="16" rx="2" stroke="currentColor" stroke-width="1.6"/><path d="M8 8h5.5M8 11h4M8 14h3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="m15.5 15.5 1.7 1.7 3.3-3.3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
          },
          {
            id: 'toggleTranslationSegmentLock',
            label: 'Lock or Unlock This Part',
            command: 'toggleTranslationSegmentLock',
            shortcut: 'Mod-Alt-Shift-k',
            icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" focusable="false" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2" stroke="currentColor" stroke-width="1.6"/><path d="M8.5 10V7.5a3.5 3.5 0 1 1 7 0V10" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="15" r="1.2" fill="currentColor"/></svg>',
          },
          {
            id: 'toggleTranslationRealtime',
            label: 'Check Translation While Typing',
            command: 'toggleTranslationRealtime',
            icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" focusable="false" aria-hidden="true"><path d="M4.5 12a7.5 7.5 0 1 1 7.5 7.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M9.5 19.5H5.5v-4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 8v4l2.5 2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
          },
        ],
      },
    ],

    commands: {
      translationWorkflow: (_value?: unknown, context?: { editorElement?: unknown; contentElement?: unknown }) => {
        const editor = resolveEditorFromContext(context, false, false);
        if (!editor) return false;

        const resolved = optionsByEditor.get(editor) || options;
        ensureState(editor, resolved);
        optionsByEditor.set(editor, resolved);
        lastActiveEditor = editor;
        showPanel(editor);
        return true;
      },

      openTranslationWorkflowPanel: (_value?: unknown, context?: { editorElement?: unknown; contentElement?: unknown }) => {
        const editor = resolveEditorFromContext(context, false, false);
        if (!editor) return false;

        const resolved = optionsByEditor.get(editor) || options;
        ensureState(editor, resolved);
        optionsByEditor.set(editor, resolved);
        lastActiveEditor = editor;
        showPanel(editor);
        return true;
      },

      toggleTranslationWorkflowPanel: (value?: boolean, context?: { editorElement?: unknown; contentElement?: unknown }) => {
        const editor = resolveEditorFromContext(context, false, false);
        if (!editor) return false;

        const resolved = optionsByEditor.get(editor) || options;
        ensureState(editor, resolved);
        optionsByEditor.set(editor, resolved);
        lastActiveEditor = editor;
        return togglePanel(editor, typeof value === 'boolean' ? value : undefined);
      },

      runTranslationLocaleValidation: (
        _value?: unknown,
        context?: { editorElement?: unknown; contentElement?: unknown },
      ) => {
        const editor = resolveEditorFromContext(context, false, false);
        if (!editor) return false;

        const resolved = optionsByEditor.get(editor) || options;
        ensureState(editor, resolved);
        optionsByEditor.set(editor, resolved);
        lastActiveEditor = editor;

        runValidation(editor, 'command', true);
        return true;
      },

      toggleTranslationRealtime: (value?: boolean, context?: { editorElement?: unknown; contentElement?: unknown }) => {
        const editor = resolveEditorFromContext(context, false, false);
        if (!editor) return false;

        const resolved = optionsByEditor.get(editor) || options;
        ensureState(editor, resolved);
        optionsByEditor.set(editor, resolved);
        lastActiveEditor = editor;

        return toggleRealtime(editor, typeof value === 'boolean' ? value : undefined);
      },

      toggleTranslationSegmentLock: (
        value?: boolean | { locked?: boolean; segmentId?: string },
        context?: { editorElement?: unknown; contentElement?: unknown },
      ) => {
        const editor = resolveEditorFromContext(context, false, false);
        if (!editor) return false;

        const resolved = optionsByEditor.get(editor) || options;
        ensureState(editor, resolved);
        optionsByEditor.set(editor, resolved);
        lastActiveEditor = editor;

        const explicit = typeof value === 'boolean' ? value : value?.locked;
        const segmentId = typeof value === 'object' ? value?.segmentId : undefined;
        return setSegmentLock(editor, segmentId, explicit);
      },

      setTranslationLocales: (
        value?: { sourceLocale?: string; targetLocale?: string },
        context?: { editorElement?: unknown; contentElement?: unknown },
      ) => {
        const editor = resolveEditorFromContext(context, false, false);
        if (!editor || !value || typeof value !== 'object') return false;

        const resolved = optionsByEditor.get(editor) || options;
        const state = ensureState(editor, resolved);
        optionsByEditor.set(editor, resolved);

        if (typeof value.sourceLocale === 'string' && value.sourceLocale.trim()) {
          state.sourceLocale = sanitizeLocale(value.sourceLocale);
        }

        if (typeof value.targetLocale === 'string' && value.targetLocale.trim()) {
          state.targetLocale = sanitizeLocale(value.targetLocale);
        }

        state.snapshot = '';
        runValidation(editor, 'set-locales', true);
        return true;
      },

      captureTranslationSourceSnapshot: (
        _value?: unknown,
        context?: { editorElement?: unknown; contentElement?: unknown },
      ) => {
        const editor = resolveEditorFromContext(context, false, false);
        if (!editor) return false;

        const resolved = optionsByEditor.get(editor) || options;
        ensureState(editor, resolved);
        optionsByEditor.set(editor, resolved);
        lastActiveEditor = editor;

        return captureSourceSnapshot(editor);
      },

      setTranslationWorkflowOptions: (
        value?: Partial<TranslationWorkflowPluginOptions>,
        context?: { editorElement?: unknown; contentElement?: unknown },
      ) => {
        const editor = resolveEditorFromContext(context, false, false);
        if (!editor || !value || typeof value !== 'object') return false;

        const current = optionsByEditor.get(editor) || options;
        const currentRaw = rawOptionsByEditor.get(editor) || toRawOptions(current);

        const mergedRaw: TranslationWorkflowPluginOptions = {
          ...currentRaw,
          ...value,
          labels: {
            ...(currentRaw.labels || {}),
            ...(value.labels || {}),
          },
          localeRules: Array.isArray(value.localeRules) ? value.localeRules : currentRaw.localeRules,
          locales: Array.isArray(value.locales) ? value.locales : currentRaw.locales,
          normalizeText: value.normalizeText || current.normalizeText,
        };

        const merged = normalizeOptions(mergedRaw);
        optionsByEditor.set(editor, merged);
        rawOptionsByEditor.set(editor, mergedRaw);

        const state = ensureState(editor, merged);
        if (typeof value.enableRealtime === 'boolean') {
          state.realtimeEnabled = value.enableRealtime;
        }

        if (typeof value.sourceLocale === 'string' && value.sourceLocale.trim()) {
          state.sourceLocale = sanitizeLocale(value.sourceLocale);
        }

        if (typeof value.targetLocale === 'string' && value.targetLocale.trim()) {
          state.targetLocale = sanitizeLocale(value.targetLocale);
        }

        state.snapshot = '';
        runValidation(editor, 'set-options', true);
        refreshPanel(editor);
        updateToolbarState(editor);
        return true;
      },

      getTranslationWorkflowState: (
        value?: ((state: TranslationWorkflowRuntimeState) => void) | unknown,
        context?: { editorElement?: unknown; contentElement?: unknown },
      ) => {
        const editor = resolveEditorFromContext(context, false, false);
        if (!editor) return false;

        const resolved = optionsByEditor.get(editor) || options;
        ensureState(editor, resolved);

        const snapshot = getRuntimeStateSnapshot(editor);
        if (typeof value === 'function') {
          try {
            (value as (state: TranslationWorkflowRuntimeState) => void)(snapshot);
          } catch {
            // Ignore callback errors.
          }
        }

        (editor as any).__translationWorkflowState = snapshot;
        editor.dispatchEvent(
          new CustomEvent('editora:translation-workflow-state', {
            bubbles: true,
            detail: snapshot,
          }),
        );
        return true;
      },
    },

    keymap: {
      'Mod-Alt-Shift-l': 'toggleTranslationWorkflowPanel',
      'Mod-Alt-Shift-k': 'toggleTranslationSegmentLock',
    },

    init: function init(this: any, context?: { editorElement?: HTMLElement }) {
      pluginInstanceCount += 1;

      const runtimeRaw =
        this && typeof this.__pluginConfig === 'object'
          ? ({ ...rawOptions, ...(this.__pluginConfig as TranslationWorkflowPluginOptions) } as TranslationWorkflowPluginOptions)
          : rawOptions;

      const runtimeConfig = normalizeOptions(runtimeRaw);
      if (this && typeof this === 'object') optionsByEditor.register(this, runtimeConfig);
      if (this && typeof this === 'object') rawOptionsByEditor.register(this, runtimeRaw);
      bindGlobalHandlers(runtimeConfig);

      // The editor may not have built its text area yet: its options are found through the plugin then.
      const editor = initEditor(context, EDITOR_CONTENT_SELECTOR);
      if (!editor) return;

      lastActiveEditor = editor;
      instanceEditors.add(editor);

      const state = ensureState(editor, runtimeConfig);
      optionsByEditor.set(editor, runtimeConfig);
      rawOptionsByEditor.set(editor, runtimeRaw);

      state.segments = extractSegments(editor, runtimeConfig, state);
      runValidation(editor, 'init', true);
      updateToolbarState(editor);
    },

    destroy: () => {
      instanceEditors.forEach((editor) => cleanupEditor(editor));
      instanceEditors.clear();

      pluginInstanceCount = Math.max(0, pluginInstanceCount - 1);
      if (pluginInstanceCount > 0) return;

      unbindGlobalHandlers();
    },
  };
  rawOptionsByEditor.register(plugin, rawOptions);
  return optionsByEditor.register(plugin, options);
};
