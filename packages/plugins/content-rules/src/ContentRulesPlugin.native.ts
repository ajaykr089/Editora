import { rangeInBlock, readTextBlocks } from '../../shared/blockText';
import { whilePageLives } from '../../shared/whilePageLives';
import { countWords, findPhrase, readingEase, splitSentences } from './prose';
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
const STYLE_ID = 'rte-content-rules-styles';
const PANEL_CLASS = 'rte-content-rules-panel';
const DARK_THEME_SELECTOR = ':is([data-theme="dark"], .dark, .editora-theme-dark, .rte-theme-dark)';

export type ContentRulesSeverity = 'error' | 'warning' | 'info';

export interface ContentRuleIssue {
  id: string;
  ruleId: string;
  severity: ContentRulesSeverity;
  message: string;
  excerpt?: string;
  suggestion?: string;
  locateText?: string;
  selector?: string;
}

export interface ContentRulesLabels {
  panelTitle?: string;
  /** @deprecated The panel is named by `panelTitle`. */
  panelAriaLabel?: string;
  runAuditText?: string;
  realtimeOnText?: string;
  realtimeOffText?: string;
  closeText?: string;
  noIssuesText?: string;
  summaryPrefix?: string;
  locateText?: string;
  bannedWordMessage?: string;
  requiredHeadingMessage?: string;
  sentenceLengthMessage?: string;
  readabilityMessage?: string;
}

export interface ContentRulesContext {
  editor: HTMLElement;
  editorRoot: HTMLElement;
  text: string;
  html: string;
  wordCount: number;
  sentenceCount: number;
  /** 100 when the text was not scored: there is none, or it is not English. */
  readabilityScore: number;
  readabilityScored: boolean;
}

export interface ContentRuleDefinition {
  id: string;
  severity?: ContentRulesSeverity;
  evaluate: (context: ContentRulesContext) => ContentRuleIssue[] | Promise<ContentRuleIssue[]>;
}

export interface ContentRulesPluginOptions {
  bannedWords?: string[];
  requiredHeadings?: string[];
  maxSentenceWords?: number;
  minReadabilityScore?: number;
  maxIssues?: number;
  debounceMs?: number;
  enableRealtime?: boolean;
  labels?: ContentRulesLabels;
  normalizeText?: (value: string) => string;
  customRules?: ContentRuleDefinition[];
}

interface ResolvedContentRulesOptions {
  bannedWords: string[];
  requiredHeadings: string[];
  maxSentenceWords: number;
  minReadabilityScore: number;
  maxIssues: number;
  debounceMs: number;
  enableRealtime: boolean;
  labels: Required<ContentRulesLabels>;
  normalizeText: (value: string) => string;
  customRules: ContentRuleDefinition[];
}

interface AuditMetrics {
  /** 100 when the text was not scored: there is none, or it is not English. */
  readabilityScore: number;
  readabilityScored: boolean;
  wordCount: number;
  sentenceCount: number;
}

const defaultLabels: Required<ContentRulesLabels> = {
  panelTitle: 'Content rules',
  panelAriaLabel: 'Content rules panel',
  runAuditText: 'Check now',
  realtimeOnText: 'Check while typing',
  realtimeOffText: 'Check while typing',
  closeText: 'Close',
  noIssuesText: 'The text follows every rule.',
  summaryPrefix: '',
  locateText: 'Show in the text',
  bannedWordMessage: 'Word to avoid',
  requiredHeadingMessage: 'Missing heading',
  sentenceLengthMessage: 'Long sentence',
  readabilityMessage: 'Hard to read',
};

const optionsByEditor = new EditorOptions<ResolvedContentRulesOptions>();
const issuesByEditor = new WeakMap<HTMLElement, ContentRuleIssue[]>();
const auditMetricsByEditor = new WeakMap<HTMLElement, AuditMetrics>();
const realtimeEnabledByEditor = new WeakMap<HTMLElement, boolean>();
const debounceTimerByEditor = new WeakMap<HTMLElement, number>();
const snapshotByEditor = new WeakMap<HTMLElement, string>();
const scanVersionByEditor = new WeakMap<HTMLElement, number>();
const panelByEditor = new Map<HTMLElement, HTMLElement>();
const panelVisibleByEditor = new WeakMap<HTMLElement, boolean>();
const activeDebounceTimers = new Set<number>();

let pluginInstanceCount = 0;
let panelSequence = 0;
let fallbackOptions: ResolvedContentRulesOptions | null = null;
let lastActiveEditor: HTMLElement | null = null;

let globalFocusInHandler: ((event: FocusEvent) => void) | null = null;
let globalInputHandler: ((event: Event) => void) | null = null;
let globalKeydownHandler: ((event: KeyboardEvent) => void) | null = null;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function mergeLabels(labels?: ContentRulesLabels): Required<ContentRulesLabels> {
  return {
    ...defaultLabels,
    ...(labels || {}),
  };
}

function defaultNormalizeText(value: string): string {
  return value.replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim();
}

function normalizeList(values?: string[]): string[] {
  if (!values) return [];
  const unique = new Set<string>();

  values.forEach((value) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    unique.add(trimmed);
  });

  return Array.from(unique);
}

function normalizeOptions(raw: ContentRulesPluginOptions = {}): ResolvedContentRulesOptions {
  return {
    bannedWords: normalizeList(raw.bannedWords),
    requiredHeadings: normalizeList(raw.requiredHeadings),
    maxSentenceWords: Math.max(8, Number(raw.maxSentenceWords ?? 32)),
    minReadabilityScore: Math.max(0, Math.min(120, Number(raw.minReadabilityScore ?? 55))),
    maxIssues: Math.max(1, Number(raw.maxIssues ?? 100)),
    debounceMs: Math.max(50, Number(raw.debounceMs ?? 220)),
    enableRealtime: raw.enableRealtime !== false,
    labels: mergeLabels(raw.labels),
    normalizeText: raw.normalizeText || defaultNormalizeText,
    customRules: Array.isArray(raw.customRules) ? raw.customRules : [],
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

  return null;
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

function resolveEditorFromContext(
  context?: { editorElement?: unknown; contentElement?: unknown },
  allowFirstMatch = true,
): HTMLElement | null {
  if (context?.contentElement instanceof HTMLElement) return context.contentElement;

  if (context?.editorElement instanceof HTMLElement) {
    const host = context.editorElement;
    if (host.matches(EDITOR_CONTENT_SELECTOR)) return host;
    const content = host.querySelector(EDITOR_CONTENT_SELECTOR);
    if (content instanceof HTMLElement) return content;
  }

  const explicitContext = consumeCommandEditorContext();
  if (explicitContext) return explicitContext;

  const selection = activeSelection();
  if (selection && selection.rangeCount > 0) {
    const node = selection.getRangeAt(0).startContainer;
    const element = getElementFromNode(node);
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
  if (lastActiveEditor && !lastActiveEditor.isConnected) {
    lastActiveEditor = null;
  }
  if (!allowFirstMatch) return null;

  return soleEditor(EDITOR_CONTENT_SELECTOR);
}

function isEditorReadonly(editor: HTMLElement): boolean {
  return editor.getAttribute('contenteditable') === 'false' || editor.getAttribute('data-readonly') === 'true';
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createIssueId(ruleId: string, index: number): string {
  return `${ruleId}-${index}`;
}

function limitReached(issues: ContentRuleIssue[], maxIssues: number): boolean {
  return issues.length >= maxIssues;
}

function pushIssue(issues: ContentRuleIssue[], issue: ContentRuleIssue, maxIssues: number): void {
  if (limitReached(issues, maxIssues)) return;
  issues.push(issue);
}

function truncate(value: string, limit = 140): string {
  if (value.length <= limit) return value;
  return `${value.slice(0, limit - 1).trimEnd()}...`;
}

function normalizeIssue(
  issue: ContentRuleIssue,
  fallbackRuleId: string,
  fallbackSeverity: ContentRulesSeverity,
  index: number,
): ContentRuleIssue {
  return {
    id: issue.id || createIssueId(fallbackRuleId, index),
    ruleId: issue.ruleId || fallbackRuleId,
    severity: issue.severity || fallbackSeverity,
    message: issue.message || fallbackRuleId,
    excerpt: issue.excerpt ? truncate(issue.excerpt, 220) : undefined,
    suggestion: issue.suggestion,
    locateText: issue.locateText,
    selector: issue.selector,
  };
}

function collectHeadingSet(editor: HTMLElement, normalizeText: (value: string) => string): Set<string> {
  const headings = Array.from(editor.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6'));
  const set = new Set<string>();

  headings.forEach((heading) => {
    const value = normalizeText(heading.textContent || '').toLowerCase();
    if (!value) return;
    set.add(value);
  });

  return set;
}

/** Where a found issue is. Ranges follow the text while people type. */
const placeByIssue = new WeakMap<ContentRuleIssue, Range>();

const excerptAround = (text: string, start: number, length: number): string =>
  text.slice(Math.max(0, start - 40), start + length + 40).replace(/\s+/g, ' ').trim();

async function runAudit(editor: HTMLElement, options: ResolvedContentRulesOptions, force = false): Promise<ContentRuleIssue[]> {
  // Code is not prose.
  const blocks = readTextBlocks(editor, 'pre');
  const text = blocks.map((block) => options.normalizeText(block.text)).filter(Boolean).join('\n');
  const html = editor.innerHTML;
  const snapshot = `${text.length}:${hashString(text)}:${html.length}:${hashString(html)}`;

  if (!force && snapshotByEditor.get(editor) === snapshot) {
    return issuesByEditor.get(editor) || [];
  }

  const nextVersion = (scanVersionByEditor.get(editor) || 0) + 1;
  scanVersionByEditor.set(editor, nextVersion);

  const wordCount = countWords(text);
  const sentences = blocks.flatMap((block) => splitSentences(block.text).map((sentence) => ({ ...sentence, block })));
  const sentenceCount = sentences.length;
  const readability = readingEase(text, sentenceCount, editor.closest('[lang]')?.getAttribute('lang') || '');
  const readabilityScore = readability ?? 100;

  const issues: ContentRuleIssue[] = [];
  const labels = options.labels;

  if (options.bannedWords.length > 0) {
    let bannedIndex = 0;
    blocks.forEach((block) => {
      const found = options.bannedWords.flatMap((phrase) => findPhrase(block.text, phrase)).sort((left, right) => left.start - right.start);
      found.forEach(({ start, value }) => {
        const issue: ContentRuleIssue = {
          id: createIssueId('banned-word', bannedIndex),
          ruleId: 'banned-word',
          severity: 'error',
          message: `${labels.bannedWordMessage}: "${value}"`,
          excerpt: excerptAround(block.text, start, value.length),
          locateText: value,
          suggestion: 'Replace or remove it.',
        };
        placeByIssue.set(issue, rangeInBlock(block, start, value.length));
        pushIssue(issues, issue, options.maxIssues);
        bannedIndex += 1;
      });
    });
  }

  if (!limitReached(issues, options.maxIssues) && options.requiredHeadings.length > 0) {
    const headingSet = collectHeadingSet(editor, options.normalizeText);
    let missingIndex = 0;

    options.requiredHeadings.forEach((heading) => {
      if (limitReached(issues, options.maxIssues)) return;
      const normalized = options.normalizeText(heading).toLowerCase();
      if (!normalized || headingSet.has(normalized)) return;

      pushIssue(
        issues,
        {
          id: createIssueId('required-heading', missingIndex),
          ruleId: 'required-heading',
          severity: 'warning',
          message: `${labels.requiredHeadingMessage}: "${heading}"`,
          suggestion: `Add a heading named "${heading}".`,
        },
        options.maxIssues,
      );
      missingIndex += 1;
    });
  }

  if (!limitReached(issues, options.maxIssues)) {
    let longSentenceIndex = 0;
    sentences.forEach((sentence) => {
      const words = countWords(sentence.text);
      if (words <= options.maxSentenceWords) return;
      const value = sentence.text.trim();
      const issue: ContentRuleIssue = {
        id: createIssueId('sentence-length', longSentenceIndex),
        ruleId: 'sentence-length',
        severity: 'warning',
        message: `${labels.sentenceLengthMessage} (${words}/${options.maxSentenceWords} words)`,
        excerpt: truncate(value, 200),
        locateText: value.slice(0, 64),
        suggestion: 'Split it into shorter sentences.',
      };
      placeByIssue.set(issue, rangeInBlock(sentence.block, sentence.start + sentence.text.indexOf(value), value.length));
      pushIssue(issues, issue, options.maxIssues);
      longSentenceIndex += 1;
    });
  }

  if (!limitReached(issues, options.maxIssues) && readability !== null && readabilityScore < options.minReadabilityScore) {
    pushIssue(
      issues,
      {
        id: createIssueId('readability', 0),
        ruleId: 'readability',
        severity: 'info',
        message: `${labels.readabilityMessage}: ${readabilityScore.toFixed(1)} < ${options.minReadabilityScore}`,
        suggestion: 'Use shorter sentences and simpler wording.',
      },
      options.maxIssues,
    );
  }

  if (!limitReached(issues, options.maxIssues) && options.customRules.length > 0) {
    const context: ContentRulesContext = {
      editor,
      editorRoot: resolveEditorRoot(editor),
      text,
      html,
      wordCount,
      sentenceCount,
      readabilityScore,
      readabilityScored: readability !== null,
    };

    for (const rule of options.customRules) {
      if (limitReached(issues, options.maxIssues)) break;

      try {
        const result = await rule.evaluate(context);
        if (!Array.isArray(result)) continue;

        for (let index = 0; index < result.length; index += 1) {
          if (limitReached(issues, options.maxIssues)) break;
          pushIssue(
            issues,
            normalizeIssue(result[index], rule.id, rule.severity || 'warning', index),
            options.maxIssues,
          );
        }
      } catch (error) {
        // One broken rule does not stop the others.
        console.error(`[content-rules] The rule "${rule.id}" failed.`, error);
      }
    }
  }

  if (scanVersionByEditor.get(editor) !== nextVersion) {
    return issuesByEditor.get(editor) || [];
  }

  const metrics: AuditMetrics = {
    readabilityScore,
    readabilityScored: readability !== null,
    wordCount,
    sentenceCount,
  };

  snapshotByEditor.set(editor, snapshot);
  issuesByEditor.set(editor, issues);
  auditMetricsByEditor.set(editor, metrics);
  refreshPanel(editor);

  editor.dispatchEvent(
    new CustomEvent('editora:content-rules-audit', {
      bubbles: true,
      detail: {
        issues,
        metrics,
      },
    }),
  );

  return issues;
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

function isPanelVisible(editor: HTMLElement): boolean {
  return panelVisibleByEditor.get(editor) === true;
}

function locateIssue(editor: HTMLElement, issue: ContentRuleIssue): boolean {
  const target = issue.selector ? editor.querySelector<HTMLElement>(issue.selector) : null;
  let range = placeByIssue.get(issue);
  if (target) {
    range = document.createRange();
    range.selectNodeContents(target);
  }
  if (!range || range.collapsed || !editor.contains(range.commonAncestorContainer)) {
    range = undefined;
    const text = issue.locateText || issue.excerpt?.replace(/…$/, '').slice(0, 64) || '';
    for (const block of text ? readTextBlocks(editor) : []) {
      const [found] = findPhrase(block.text, text);
      if (found) range = rangeInBlock(block, found.start, found.value.length);
      if (range) break;
    }
  }
  if (!range) return false;

  const start = range.startContainer;
  const element = start.nodeType === Node.ELEMENT_NODE ? (start as Element) : start.parentElement;
  editor.focus({ preventScroll: true });
  const selection = activeSelection();
  selection?.removeAllRanges();
  selection?.addRange(range.cloneRange());
  revealFromPanel(panelByEditor.get(editor), element);
  return true;
}

function getIssueById(editor: HTMLElement, issueId: string): ContentRuleIssue | undefined {
  const issues = issuesByEditor.get(editor) || [];
  return issues.find((item) => item.id === issueId);
}

function getRealtimeEnabled(editor: HTMLElement, options?: ResolvedContentRulesOptions): boolean {
  const stored = realtimeEnabledByEditor.get(editor);
  if (typeof stored === 'boolean') return stored;
  return options ? options.enableRealtime : true;
}

function updateRealtimeButtonText(editor: HTMLElement, panel: HTMLElement, options: ResolvedContentRulesOptions): void {
  const enabled = getRealtimeEnabled(editor, options);
  const { realtimeOnText, realtimeOffText } = options.labels;
  setSwitch(panel.querySelector<HTMLElement>('[data-action="toggle-realtime"]'), enabled, enabled ? realtimeOnText : realtimeOffText);
  setCommandButtonActiveState(editor, 'toggleContentRulesRealtime', enabled);
}

function refreshPanel(editor: HTMLElement): void {
  const panel = panelByEditor.get(editor);
  if (!panel) return;

  const options = optionsByEditor.get(editor) || fallbackOptions;
  if (!options) return;

  const issues = issuesByEditor.get(editor) || [];
  const metrics = auditMetricsByEditor.get(editor) || {
    readabilityScore: 100,
    readabilityScored: false,
    wordCount: 0,
    sentenceCount: 0,
  };

  const summaryEl = panel.querySelector<HTMLElement>('.rte-content-rules-summary');
  const listEl = panel.querySelector<HTMLElement>('.rte-content-rules-list');
  if (!summaryEl || !listEl) return;

  const issueText = issueSummary(issues.map((issue) => issue.severity), issues.length >= options.maxIssues);
  const readability = metrics.readabilityScored ? ` Readability ${Math.round(metrics.readabilityScore)} out of 100.` : metrics.wordCount ? ' Readability is not scored for this text.' : '';
  const prefix = options.labels.summaryPrefix ? `${options.labels.summaryPrefix}: ` : '';
  const summary = `${prefix}${issueText}.${readability}`;
  if (summaryEl.textContent !== summary) summaryEl.textContent = summary;

  if (issues.length === 0) {
    listEl.innerHTML = `<li class="rte-content-rules-empty rte-ui-empty">${UI_ICONS.check}<strong>${escapeHtml(options.labels.noIssuesText)}</strong></li>`;
    return;
  }

  keepPanelFocus(panel, () => { listEl.innerHTML = issues
    .map((issue) => {
      const more = [issue.excerpt, issue.suggestion].filter((text) => text && text !== issue.message);
      return `
        <li class="rte-content-rules-item rte-ui-card">
          <button type="button" class="rte-ui-card-button" data-action="focus-issue" data-role="issue-button"
            data-issue-id="${escapeHtml(issue.id)}" title="${escapeHtml(options.labels.locateText)}">
            ${severityIcon(issue.severity)}
            <span class="rte-content-rules-message">${escapeHtml(issue.message)}</span>
          </button>
          ${more.length ? `<div class="rte-ui-card-more">${more.map((text) => `<p>${escapeHtml(text as string)}</p>`).join('')}</div>` : ''}
        </li>
      `;
    })
    .join(''); });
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
  const panelId = `rte-content-rules-panel-${panelSequence++}`;

  const panel = document.createElement('section');
  panel.className = PANEL_CLASS;
  panel.id = panelId;
  panel.innerHTML = `
    <div class="rte-content-rules-body rte-ui-stack">
      <p class="rte-content-rules-summary rte-ui-summary" aria-live="polite"></p>
      <button type="button" data-action="toggle-realtime"></button>
      <ul class="rte-content-rules-list rte-ui-list" role="list" aria-label="${escapeHtml(options.labels.panelTitle)}"></ul>
      <button type="button" class="rte-ui-button" data-action="run-audit">${escapeHtml(options.labels.runAuditText)}</button>
    </div>
  `;

  panel.addEventListener('click', (event) => {
    const target = event.target as HTMLElement | null;
    const actionElement = target?.closest<HTMLElement>('[data-action]');
    if (!actionElement) return;

    const action = actionElement.getAttribute('data-action');
    if (!action) return;

    if (action === 'run-audit') {
      const resolved = optionsByEditor.get(editor) || fallbackOptions || options;
      void runAudit(editor, resolved, true);
      return;
    }

    if (action === 'toggle-realtime') {
      const current = getRealtimeEnabled(editor, optionsByEditor.get(editor) || fallbackOptions || options);
      const next = !current;
      realtimeEnabledByEditor.set(editor, next);
      updateRealtimeButtonText(editor, panel, optionsByEditor.get(editor) || fallbackOptions || options);
      if (next) {
        const resolved = optionsByEditor.get(editor) || fallbackOptions || options;
        void runAudit(editor, resolved, true);
      }
      return;
    }

    if (action === 'focus-issue') {
      const issueId = actionElement.getAttribute('data-issue-id') || '';
      const issue = getIssueById(editor, issueId);
      if (!issue) return;

      locateIssue(editor, issue);
    }
  });

  panel.addEventListener('keydown', (event) => {

    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;

    const focusableIssues = Array.from(panel.querySelectorAll<HTMLButtonElement>('[data-role="issue-button"]'));
    if (focusableIssues.length === 0) return;

    const active = document.activeElement as HTMLElement | null;
    const currentIndex = focusableIssues.findIndex((button) => button === active);
    if (currentIndex === -1) return;

    event.preventDefault();
    const offset = event.key === 'ArrowDown' ? 1 : -1;
    const nextIndex = (currentIndex + offset + focusableIssues.length) % focusableIssues.length;
    focusableIssues[nextIndex].focus();
  });

  panelByEditor.set(editor, panel);
  panelVisibleByEditor.set(editor, false);
  updateRealtimeButtonText(editor, panel, options);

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
      setCommandButtonActiveState(editor, 'toggleContentRulesPanel', false);
    },
  });
  panelVisibleByEditor.set(editor, true);

  refreshPanel(editor);
  setCommandButtonActiveState(editor, 'toggleContentRulesPanel', true);

  const firstButton = panel.querySelector<HTMLButtonElement>('[data-action="run-audit"]');
  firstButton?.focus();
}

function togglePanel(editor: HTMLElement, explicitValue?: boolean): boolean {
  const currentlyVisible = isPanelVisible(editor);
  const nextVisible = typeof explicitValue === 'boolean' ? explicitValue : !currentlyVisible;

  if (nextVisible) {
    showPanel(editor);
  } else {
    hidePanel(editor, false);
  }

  return true;
}

function clearDebounceTimer(editor: HTMLElement): void {
  const existing = debounceTimerByEditor.get(editor);
  if (typeof existing === 'number') {
    window.clearTimeout(existing);
    activeDebounceTimers.delete(existing);
    debounceTimerByEditor.delete(editor);
  }
}

function scheduleRealtimeAudit(editor: HTMLElement): void {
  const options = optionsByEditor.get(editor) || fallbackOptions;
  if (!options) return;
  if (!getRealtimeEnabled(editor, options)) return;

  clearDebounceTimer(editor);
  const timer = window.setTimeout(whilePageLives(() => {
    activeDebounceTimers.delete(timer);
    debounceTimerByEditor.delete(editor);
    void runAudit(editor, options, false);
  }), options.debounceMs);

  activeDebounceTimers.add(timer);
  debounceTimerByEditor.set(editor, timer);
}

function getKeyboardEventKey(event: KeyboardEvent): string {
  return typeof event.key === 'string' ? event.key.toLowerCase() : '';
}

// Mod+Alt+Shift+R opens the panel. Run Audit and Realtime are in the panel and the toolbar: their keys (L, T) are
// the translation workflow panel's and Insert Table's.
function isOpenPanelShortcut(event: KeyboardEvent): boolean {
  const key = getKeyboardEventKey(event);
  return (event.metaKey || event.ctrlKey) && event.altKey && event.shiftKey && key === 'r';
}

function ensureStylesInjected(): void {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;

  const style = createStyleElement();
  style.id = STYLE_ID;
  style.textContent = `
    .rte-toolbar-group-items.content-rules,
    .editora-toolbar-group-items.content-rules {
      display: flex;
      border: 1px solid #ccc;
      border-radius: 3px;
      background: #fff;
    }

    .rte-toolbar-group-items.content-rules .rte-toolbar-button,
    .editora-toolbar-group-items.content-rules .editora-toolbar-button {
      border: none;
      border-radius: 0px; 
    }

    .rte-toolbar-group-items.content-rules .rte-toolbar-button,
    .editora-toolbar-group-items.content-rules .editora-toolbar-button {
      border-right: 1px solid #ccc;
    }
    .rte-toolbar-group-items.content-rules .rte-toolbar-item:last-child .rte-toolbar-button,
    .editora-toolbar-group-items.content-rules .editora-toolbar-item:last-child .editora-toolbar-button {
      border-right: none;
    }
    .rte-toolbar-button[data-command="toggleContentRulesRealtime"].active,
    .editora-toolbar-button[data-command="toggleContentRulesRealtime"].active {
      background-color: #ccc;
    }

    ${DARK_THEME_SELECTOR} .rte-toolbar-group-items.content-rules,
    ${DARK_THEME_SELECTOR} .editora-toolbar-group-items.content-rules {
      border-color: #566275;
    }    
    ${DARK_THEME_SELECTOR} .rte-toolbar-group-items.content-rules .rte-toolbar-button,
    ${DARK_THEME_SELECTOR} .editora-toolbar-group-items.content-rules .editora-toolbar-button
    {
      border-color: #566275;
    }
    ${DARK_THEME_SELECTOR} .rte-toolbar-group-items.content-rules .rte-toolbar-button svg{
      fill: none;
    }
  `;

  document.head.appendChild(style);
}

function bindGlobalHandlers(options: ResolvedContentRulesOptions): void {
  fallbackOptions = options;

  if (!globalFocusInHandler) {
    globalFocusInHandler = (event: FocusEvent) => {
      const target = event.target as HTMLElement | null;
      const editor = target?.closest(EDITOR_CONTENT_SELECTOR) as HTMLElement | null;
      if (!editor) return;
      if (!optionsByEditor.owns(editor)) return;

      lastActiveEditor = editor;

      if (!optionsByEditor.has(editor)) {
        optionsByEditor.set(editor, options);
      }

      if (!issuesByEditor.has(editor)) {
        issuesByEditor.set(editor, []);
      }

      if (!realtimeEnabledByEditor.has(editor)) {
        realtimeEnabledByEditor.set(editor, options.enableRealtime);
      }

      const panel = panelByEditor.get(editor);
      if (panel) {
        updateRealtimeButtonText(editor, panel, optionsByEditor.get(editor) || options);
      }

      setCommandButtonActiveState(editor, 'toggleContentRulesPanel', isPanelVisible(editor));
      setCommandButtonActiveState(editor, 'toggleContentRulesRealtime', getRealtimeEnabled(editor, options));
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
      scheduleRealtimeAudit(editor);
    };

    document.addEventListener('input', globalInputHandler, true);
  }

  if (!globalKeydownHandler) {
    globalKeydownHandler = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;

      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select')) return;

      const isEscape = event.key === 'Escape';
      const openShortcut = isOpenPanelShortcut(event);

      // Keep native typing/Enter flow untouched for non-plugin keys.
      if (!isEscape && !openShortcut) {
        return;
      }

      const editor = resolveEditorFromContext(undefined, false);
      if (!editor || isEditorReadonly(editor)) return;
      if (!optionsByEditor.owns(editor)) return;

      const resolvedOptions = optionsByEditor.get(editor) || fallbackOptions || options;
      optionsByEditor.set(editor, resolvedOptions);
      lastActiveEditor = editor;

      if (isEscape && isPanelVisible(editor)) {
        event.preventDefault();
        hidePanel(editor, true);
        return;
      }

      if (openShortcut) {
        event.preventDefault();
        event.stopPropagation();
        togglePanel(editor);
      }
    };

    document.addEventListener('keydown', globalKeydownHandler, true);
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

  panelByEditor.forEach((panel) => undockPanel(panel));
  panelByEditor.clear();

  fallbackOptions = null;
  lastActiveEditor = null;
}

export const ContentRulesPlugin = (rawOptions: ContentRulesPluginOptions = {}): Plugin => {
  const options = normalizeOptions(rawOptions);
  ensureStylesInjected();

  const plugin: Plugin = {
    name: 'contentRules',

    toolbar: [
      {
        id: 'contentRulesGroup',
        label: 'Content Rules',
        type: 'group',
        command: 'contentRules',
        items: [
          {
            id: 'contentRules',
            label: 'Content Rules',
            command: 'toggleContentRulesPanel',
            shortcut: 'Mod-Alt-Shift-r',
            icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" focusable="false" aria-hidden="true"><path d="M6 3h9l5 5v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm8 2v4h4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 11h8M8 15h8M8 19h5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
          },
          {
            id: 'contentRulesAudit',
            label: 'Check Content Rules',
            command: 'runContentRulesAudit',
            icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" focusable="false" aria-hidden="true"><path d="M4 12h4l2 5 4-10 2 5h4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.6"/></svg>',
          },
          {
            id: 'contentRulesRealtime',
            label: 'Check Rules While Typing',
            command: 'toggleContentRulesRealtime',
            icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" focusable="false" aria-hidden="true"><path d="M12 3v4M12 17v4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M3 12h4M17 12h4M4.9 19.1l2.8-2.8M16.3 7.7l2.8-2.8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="12" cy="12" r="4" stroke="currentColor" stroke-width="1.6"/></svg>',
          },
        ],
      },
    ],

    commands: {
      contentRules: (_args?: unknown, context?: { editorElement?: unknown; contentElement?: unknown }) => {
        const editor = resolveEditorFromContext(context);
        if (!editor) return false;

        const resolvedOptions = optionsByEditor.get(editor) || options;
        optionsByEditor.set(editor, resolvedOptions);

        lastActiveEditor = editor;
        togglePanel(editor, true);
        void runAudit(editor, resolvedOptions, false);
        return true;
      },

      toggleContentRulesPanel: (
        value?: boolean,
        context?: { editorElement?: unknown; contentElement?: unknown },
      ) => {
        const editor = resolveEditorFromContext(context);
        if (!editor) return false;

        lastActiveEditor = editor;

        const resolvedOptions = optionsByEditor.get(editor) || options;
        optionsByEditor.set(editor, resolvedOptions);

        const toggled = togglePanel(editor, typeof value === 'boolean' ? value : undefined);

        if (isPanelVisible(editor)) {
          void runAudit(editor, resolvedOptions, false);
        }

        return toggled;
      },

      runContentRulesAudit: async (
        _value?: unknown,
        context?: { editorElement?: unknown; contentElement?: unknown },
      ) => {
        const editor = resolveEditorFromContext(context);
        if (!editor) return false;

        lastActiveEditor = editor;
        const resolvedOptions = optionsByEditor.get(editor) || options;
        optionsByEditor.set(editor, resolvedOptions);

        await runAudit(editor, resolvedOptions, true);
        showPanel(editor);
        return true;
      },

      toggleContentRulesRealtime: (
        value?: boolean,
        context?: { editorElement?: unknown; contentElement?: unknown },
      ) => {
        const editor = resolveEditorFromContext(context);
        if (!editor) return false;

        lastActiveEditor = editor;
        const resolvedOptions = optionsByEditor.get(editor) || options;
        optionsByEditor.set(editor, resolvedOptions);
        const next = typeof value === 'boolean' ? value : !getRealtimeEnabled(editor, resolvedOptions);
        realtimeEnabledByEditor.set(editor, next);

        const panel = panelByEditor.get(editor);
        if (panel) {
          updateRealtimeButtonText(editor, panel, resolvedOptions);
        }

        setCommandButtonActiveState(editor, 'toggleContentRulesRealtime', next);

        if (next) {
          void runAudit(editor, resolvedOptions, true);
        }

        return true;
      },

      getContentRulesIssues: (
        value?: unknown,
        context?: { editorElement?: unknown; contentElement?: unknown },
      ) => {
        const editor = resolveEditorFromContext(context);
        if (!editor) return false;

        const issues = issuesByEditor.get(editor) || [];
        if (typeof value === 'function') {
          try {
            (value as (issues: ContentRuleIssue[]) => void)(issues);
          } catch {
            // Ignore callback errors to keep command deterministic.
          }
        }
        (editor as any).__contentRulesIssues = issues;
        editor.dispatchEvent(
          new CustomEvent('editora:content-rules-issues', {
            bubbles: true,
            detail: { issues },
          }),
        );

        return true;
      },

      setContentRulesOptions: (
        value?: Partial<ContentRulesPluginOptions>,
        context?: { editorElement?: unknown; contentElement?: unknown },
      ) => {
        const editor = resolveEditorFromContext(context);
        if (!editor || !value || typeof value !== 'object') return false;

        const current = optionsByEditor.get(editor) || options;
        const merged = normalizeOptions({
          ...current,
          ...value,
          labels: {
            ...current.labels,
            ...(value.labels || {}),
          },
        });

        optionsByEditor.set(editor, merged);
        if (typeof value.enableRealtime === 'boolean') {
          realtimeEnabledByEditor.set(editor, value.enableRealtime);
        }

        if (getRealtimeEnabled(editor, merged)) {
          void runAudit(editor, merged, true);
        }

        const panel = panelByEditor.get(editor);
        if (panel) {
          updateRealtimeButtonText(editor, panel, merged);
          refreshPanel(editor);
        }

        return true;
      },
    },

    keymap: {
      'Mod-Alt-Shift-r': 'toggleContentRulesPanel',
    },

    init: function init(this: any, context?: { editorElement?: HTMLElement }) {
      pluginInstanceCount += 1;

      const runtimeConfig =
        this && typeof this.__pluginConfig === 'object'
          ? normalizeOptions({ ...options, ...(this.__pluginConfig as ContentRulesPluginOptions) })
          : options;

      if (this && typeof this === 'object') optionsByEditor.register(this, runtimeConfig);
      bindGlobalHandlers(runtimeConfig);

      // The editor may not have built its text area yet: its options are found through the plugin then.
      const editor = initEditor(context, EDITOR_CONTENT_SELECTOR);

      if (!editor) return;

      lastActiveEditor = editor;
      optionsByEditor.set(editor, runtimeConfig);
      realtimeEnabledByEditor.set(editor, runtimeConfig.enableRealtime);
      issuesByEditor.set(editor, []);
      setCommandButtonActiveState(editor, 'toggleContentRulesPanel', false);
      setCommandButtonActiveState(editor, 'toggleContentRulesRealtime', runtimeConfig.enableRealtime);

      if (runtimeConfig.enableRealtime) {
        scheduleRealtimeAudit(editor);
      }
    },

    destroy: () => {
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
