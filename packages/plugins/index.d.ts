import type { Plugin } from "@editora/core";

export interface ApiConfig {
  apiUrl: string;
  headers?: Record<string, string>;
}

export interface DocumentManagerLabels {
  reading: string; making: string; imported: string; saved: string; importFailed: string; exportFailed: string;
  loadFailed: string; readOnly: string; editorGone: string; noEditor: string; allKept: string; onlyLooks: string;
  lostOne: string; lostMany: string; replaced: string; undo: string; undone: string; dismiss: string; serverFailed: string;
  unreadableTitle: string; unreadableText: string; unreadableHelp: string; print: string; downloadAnyway: string;
}

export interface ImportedWordFile {
  file: File;
  /** The HTML that is now in the editor. */
  html: string;
  /** Page size, margins, header and footer: give them back in `word` to write them again. */
  layout: Record<string, unknown>;
  comments: CommentThread[];
  /** What could not be kept, in plain sentences. */
  warnings: string[];
  editor: HTMLElement;
}

export interface ExportedFile {
  format: 'word' | 'pdf';
  filename: string;
  warnings: string[];
  editor: HTMLElement;
}

export interface DocumentManagerConfig {
  /** A server that makes the Word file. Without it, files are made in the browser. */
  apiUrl?: string;
  apiEndpoints: { exportWord: string };
  headers?: Record<string, string>;
  /** Make the Word file in the browser when the server fails or there is none. Default true. */
  useClientSideFallback?: boolean;
  /** Name of the file, without its extension. Default: the first heading, or "document". */
  fileName?: string | ((editor: HTMLElement) => string);
  /** The options of `writeDocx` in `@editora/docx`. */
  word?: object | ((editor: HTMLElement) => object | Promise<object>);
  /** The options of `writePdf` in `@editora/pdf`. */
  pdf?: object | ((editor: HTMLElement) => object | Promise<object>);
  /** The options of `readDocx` in `@editora/docx`. */
  wordImport?: object;
  onImport?: (result: ImportedWordFile) => void;
  onExport?: (result: ExportedFile) => void;
  /** The words on the message cards. */
  labels?: Partial<DocumentManagerLabels>;
}

export interface MergeTagItem {
  key?: string;
  label: string;
  category?: string;
  preview?: string;
  description?: string;
  value?: string;
}

export interface MergeTagCategory {
  id?: string;
  name: string;
  tags: MergeTagItem[];
}

export interface MergeTagDialogOptions {
  title?: string;
  searchPlaceholder?: string;
  emptyStateText?: string;
  cancelText?: string;
  insertText?: string;
  showPreview?: boolean;
  notSetUpText?: string;
  previewLabel?: string;
}

export interface MergeTagPluginOptions {
  tags?: MergeTagItem[];
  categories?: MergeTagCategory[];
  defaultCategory?: string;
  dialog?: MergeTagDialogOptions;
  tokenTemplate?: string | ((tag: MergeTagItem & { key: string; category: string }) => string);
}

export interface TrackChangesPluginOptions {
  /** The name on this user's suggestions. */
  author?: string;
  enabledByDefault?: boolean;
  includeTimestamp?: boolean;
  /** `reviewer`: every edit is a suggestion, and only an editor can accept it. Default `editor`. */
  role?: "editor" | "reviewer";
  /** Leave inserted and deleted text editable in the document, for touch keyboards. Default false. */
  editableSuggestions?: boolean;
}

export type VersionDiffMode = "word" | "line";

export interface VersionDiffLabels {
  title?: string;
  baseline?: string;
  current?: string;
  noChanges?: string;
  loading?: string;
  tabInline?: string;
  tabSideBySide?: string;
  refresh?: string;
  setBaseline?: string;
  close?: string;
  mode?: string;
  ignoreWhitespace?: string;
  largeDocFallback?: string;
  /** Shown when `getBaselineHtml` fails. */
  loadError?: string;
  /** The choices for `mode`. */
  modeWord?: string;
  modeLine?: string;
  onlyChanges?: string;
  previousChange?: string;
  nextChange?: string;
}

export interface VersionDiffOpenArgs {
  baselineHtml?: string;
  mode?: VersionDiffMode;
  ignoreWhitespace?: boolean;
}

export interface VersionDiffPluginOptions {
  baselineHtml?: string;
  /** Loads the version to compare with. When it fails, the dialog says so and offers to try again. */
  getBaselineHtml?: (context: { editor: HTMLElement; editorRoot: HTMLElement }) => string | Promise<string>;
  /** `word` marks the words that changed; `line` shows a changed paragraph as removed and added whole. */
  mode?: VersionDiffMode;
  ignoreWhitespace?: boolean;
  maxTokens?: number;
  maxMatrixSize?: number;
  labels?: VersionDiffLabels;
}

export interface ConditionalContentLabels {
  dialogTitleInsert?: string;
  dialogTitleEdit?: string;
  conditionLabel?: string;
  conditionPlaceholder?: string;
  audienceLabel?: string;
  audiencePlaceholder?: string;
  localeLabel?: string;
  localePlaceholder?: string;
  elseLabel?: string;
  saveText?: string;
  cancelText?: string;
  blockIfLabel?: string;
  blockElseLabel?: string;
  allAudiencesText?: string;
  allLocalesText?: string;
  conditionErrorText?: string;
  unreadConditionsText?: string;
  contextErrorText?: string;
}

export interface ConditionalBlockConfig {
  condition?: string;
  audience?: string[];
  locale?: string[];
  hasElse?: boolean;
}

export interface ConditionalContentDialogArgs extends ConditionalBlockConfig {
  target?: "insert" | "edit";
}

export interface ConditionalContentPluginOptions {
  defaultCondition?: string;
  defaultAudience?: string[];
  defaultLocale?: string[];
  enableElseByDefault?: boolean;
  labels?: ConditionalContentLabels;
  context?: Record<string, unknown> | (() => Record<string, unknown>);
  getContext?: (context: { editor: HTMLElement; editorRoot: HTMLElement }) => Record<string, unknown> | Promise<Record<string, unknown>>;
  currentAudience?: string | string[];
  currentLocale?: string | string[];
  evaluateCondition?: (condition: string, context: Record<string, unknown>) => boolean;
}

export type DataBindingFormat = "text" | "number" | "currency" | "date" | "json";

export interface DataBindingLabels {
  dialogTitleInsert?: string;
  dialogTitleEdit?: string;
  keyLabel?: string;
  keyPlaceholder?: string;
  fallbackLabel?: string;
  fallbackPlaceholder?: string;
  formatLabel?: string;
  currencyLabel?: string;
  currencyPlaceholder?: string;
  saveText?: string;
  cancelText?: string;
  previewOnText?: string;
  previewOffText?: string;
  tokenAriaPrefix?: string;
  dataErrorText?: string;
}

export interface DataBindingTokenConfig {
  key: string;
  fallback?: string;
  format?: DataBindingFormat;
  currency?: string;
}

export interface DataBindingDialogArgs extends Partial<DataBindingTokenConfig> {
  target?: "insert" | "edit";
}

export interface DataBindingApiRequestContext {
  editor: HTMLElement;
  editorRoot: HTMLElement;
  signal: AbortSignal;
}

export interface DataBindingApiConfig {
  url: string;
  method?: string;
  headers?: Record<string, string> | ((ctx: DataBindingApiRequestContext) => Record<string, string>);
  credentials?: RequestCredentials;
  mode?: RequestMode;
  cache?: RequestCache;
  params?: Record<string, string> | ((ctx: DataBindingApiRequestContext) => Record<string, string>);
  body?:
    | Record<string, unknown>
    | BodyInit
    | ((ctx: DataBindingApiRequestContext) => Record<string, unknown> | BodyInit | undefined);
  buildRequest?: (ctx: DataBindingApiRequestContext) => { url: string; init?: RequestInit };
  responseType?: "json" | "text";
  responsePath?: string;
  transformResponse?: (response: unknown, ctx: DataBindingApiRequestContext) => Record<string, unknown>;
  timeoutMs?: number;
  onError?: (error: unknown, ctx: DataBindingApiRequestContext) => void;
}

export interface DataBindingPluginOptions {
  data?: Record<string, unknown> | (() => Record<string, unknown> | Promise<Record<string, unknown>>);
  getData?: (context: { editor: HTMLElement; editorRoot: HTMLElement }) => Record<string, unknown> | Promise<Record<string, unknown>>;
  api?: DataBindingApiConfig;
  cacheTtlMs?: number;
  labels?: DataBindingLabels;
  defaultFormat?: DataBindingFormat;
  defaultFallback?: string;
  locale?: string;
  numberFormatOptions?: Intl.NumberFormatOptions;
  dateFormatOptions?: Intl.DateTimeFormatOptions;
}

export type ContentRulesSeverity = "error" | "warning" | "info";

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

export type CitationStyle = "apa" | "mla" | "chicago";

export interface CitationRecord {
  id: string;
  author: string;
  year?: string;
  title: string;
  source?: string;
  url?: string;
  note?: string;
}

export interface CitationInput {
  id?: string;
  author: string;
  year?: string;
  title: string;
  source?: string;
  url?: string;
  note?: string;
}

export interface CitationsLabels {
  panelTitle?: string;
  panelAriaLabel?: string;
  styleLabel?: string;
  authorLabel?: string;
  yearLabel?: string;
  titleLabel?: string;
  sourceLabel?: string;
  urlLabel?: string;
  noteLabel?: string;
  insertText?: string;
  refreshText?: string;
  closeText?: string;
  bibliographyTitle?: string;
  footnotesTitle?: string;
  noCitationsText?: string;
  styleButtonPrefix?: string;
  recentHeading?: string;
  deleteRecentText?: string;
  summaryPrefix?: string;
  invalidMessage?: string;
}

export interface CitationsPluginOptions {
  defaultStyle?: CitationStyle;
  enableFootnoteSync?: boolean;
  debounceMs?: number;
  maxRecentCitations?: number;
  labels?: CitationsLabels;
  normalizeText?: (value: string) => string;
  generateCitationId?: (context: { editor: HTMLElement; index: number }) => string;
}

export type ApprovalStatus = 'draft' | 'review' | 'approved';

export interface ApprovalUser {
  /** Tells people with the same name apart. */
  id?: string;
  name: string;
}

export interface ApprovalComment {
  id: string;
  author: string;
  authorId?: string;
  message: string;
  /** `system`: an entry the workflow made itself, such as "Review requested." */
  kind: 'comment' | 'system';
  createdAt: string;
}

export interface ApprovalSignoff {
  id: string;
  author: string;
  authorId?: string;
  comment?: string;
  createdAt: string;
  /** SHA-256, in hex, of the HTML that was approved, as the editor gives it (`onStateChange`'s `html`). */
  contentHash?: string;
  /** Set when the sign-off stopped counting: the text changed after it, or the document was reopened. */
  withdrawnAt?: string;
}

export interface ApprovalWorkflowState {
  status: ApprovalStatus;
  locked: boolean;
  comments: ApprovalComment[];
  signoffs: ApprovalSignoff[];
  updatedAt: string;
  /** The text in the editor is not the text that was signed off. Only seen after restoring a state. */
  contentChanged?: boolean;
}

export interface ApprovalWorkflowLabels {
  panelTitle?: string;
  panelAriaLabel?: string;
  statusLabel?: string;
  statusDraftText?: string;
  statusReviewText?: string;
  statusApprovedText?: string;
  requestReviewText?: string;
  approveText?: string;
  requestChangesText?: string;
  reopenDraftText?: string;
  addCommentText?: string;
  actorLabel?: string;
  actorPlaceholder?: string;
  signingAsText?: string;
  commentLabel?: string;
  commentPlaceholder?: string;
  closeText?: string;
  commentsHeading?: string;
  signoffsHeading?: string;
  noCommentsText?: string;
  noSignoffsText?: string;
  /** @deprecated No longer shown. */
  summaryPrefix?: string;
  lockedSuffix?: string;
  /** @deprecated No longer shown. */
  shortcutText?: string;
  approveCommentRequiredText?: string;
  nameRequiredText?: string;
  alreadyApprovedText?: string;
  notAllowedText?: string;
  withdrawnText?: string;
  contentChangedText?: string;
  openSuggestionsText?: string;
}

export interface ApprovalWorkflowPluginOptions {
  defaultStatus?: ApprovalStatus;
  /** Makes the text read-only while it is approved. On by default. */
  lockOnApproval?: boolean;
  maxHistoryEntries?: number;
  requireCommentOnApprove?: boolean;
  /** Who is signed in to your application. Everything is recorded under this name, and the panel does not ask for one. */
  user?: ApprovalUser | (() => ApprovalUser | null | undefined);
  /** Whether this person may approve. On by default. Your server has to check it as well. */
  canApprove?: boolean | ((user: ApprovalUser | null) => boolean);
  /** How many different people have to approve the same text. 1 by default. */
  requiredApprovals?: number;
  /** A state saved earlier, to continue from. */
  state?: ApprovalWorkflowState | null;
  /**
   * Called with every change made here, for you to save. `html` is the text the state belongs to: while there
   * are sign-offs, the exact text they were given for.
   */
  onStateChange?: (state: ApprovalWorkflowState, detail: { html: string; editor: HTMLElement }) => void;
  /** The name to use when there is no `user`. Without either, the panel asks for a name. */
  defaultActor?: string;
  labels?: ApprovalWorkflowLabels;
  normalizeText?: (value: string) => string;
}

export type PIIRedactionType = "email" | "phone" | "ssn" | "credit-card" | "ipv4" | "api-key" | "jwt" | "iban";
export type PIIRedactionSeverity = "high" | "medium" | "low";
export type PIIRedactionMode = "token" | "mask";

export interface PIIFinding {
  id: string;
  type: PIIRedactionType;
  severity: PIIRedactionSeverity;
  match: string;
  masked: string;
  occurrence: number;
  excerpt?: string;
  suggestion?: string;
  location: "text" | "link" | "description" | "attribute";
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
  matchLabel?: string;
  maskedLabel?: string;
  excerptLabel?: string;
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

export type SmartPasteProfile = "fidelity" | "balanced" | "plain";
export type SmartPasteSource = "word" | "google-docs" | "html" | "plain";

export interface SmartPasteLabels {
  panelTitle?: string;
  panelAriaLabel?: string;
  enabledText?: string;
  disabledText?: string;
  toggleOnText?: string;
  toggleOffText?: string;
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

export interface BlocksLibraryItem {
  id: string;
  label: string;
  html: string;
  description?: string;
  category?: string;
  tags?: string[];
  keywords?: string[];
}

export interface BlocksLibraryItemInput {
  id?: string;
  label: string;
  html: string;
  description?: string;
  category?: string;
  tags?: string[];
  keywords?: string[];
}

export interface BlocksLibraryLabels {
  panelTitle?: string;
  panelAriaLabel?: string;
  searchLabel?: string;
  searchPlaceholder?: string;
  categoryLabel?: string;
  allCategoriesText?: string;
  recentHeading?: string;
  insertText?: string;
  closeText?: string;
  noResultsText?: string;
  summaryPrefix?: string;
  loadingText?: string;
  loadErrorText?: string;
  readonlyMessage?: string;
  shortcutText?: string;
  helperText?: string;
  /** Shown when the editor has no blocks at all. */
  notSetUpText?: string;
  lastInsertedPrefix?: string;
  resultsListLabel?: string;
}

export interface BlocksLibraryRequestContext {
  editor: HTMLElement;
  editorRoot: HTMLElement;
  signal: AbortSignal;
}

export interface BlocksLibraryPluginOptions {
  blocks?: BlocksLibraryItemInput[];
  defaultCategory?: string;
  maxResults?: number;
  maxRecentBlocks?: number;
  debounceMs?: number;
  cacheTtlMs?: number;
  labels?: BlocksLibraryLabels;
  normalizeText?: (value: string) => string;
  sanitizeBlockHtml?: (html: string, block: BlocksLibraryItemInput) => string;
  getBlocks?: (
    context: BlocksLibraryRequestContext,
  ) => BlocksLibraryItemInput[] | Promise<BlocksLibraryItemInput[]>;
}

export interface BlocksLibraryRuntimeState {
  query: string;
  category: string;
  selectedBlockId: string | null;
  totalMatches: number;
  visibleMatches: number;
  recentBlockIds: string[];
  lastInsertedBlockId: string | null;
  loading: boolean;
  loadError: string | null;
}

export type DocSchemaIssueType = "missing-section" | "duplicate-section" | "out-of-order" | "unknown-heading";
export type DocSchemaIssueSeverity = "error" | "warning" | "info";

export interface DocSchemaIssue {
  id: string;
  type: DocSchemaIssueType;
  severity: DocSchemaIssueSeverity;
  message: string;
  sectionId?: string;
  sectionTitle?: string;
  headingText?: string;
  suggestion?: string;
}

export interface DocSchemaSection {
  id?: string;
  title: string;
  aliases?: string[];
  minOccurrences?: number;
  maxOccurrences?: number;
  placeholder?: string;
}

export interface DocSchemaDefinition {
  id?: string;
  label: string;
  description?: string;
  strictOrder?: boolean;
  allowUnknownHeadings?: boolean;
  sections: DocSchemaSection[];
}

export interface DocSchemaLabels {
  panelTitle?: string;
  panelAriaLabel?: string;
  schemaLabel?: string;
  schemaDescriptionPrefix?: string;
  validateText?: string;
  insertMissingText?: string;
  realtimeOnText?: string;
  realtimeOffText?: string;
  closeText?: string;
  noIssuesText?: string;
  summaryPrefix?: string;
  issueListLabel?: string;
  shortcutText?: string;
  helperText?: string;
  readonlyMessage?: string;
  defaultPlaceholderText?: string;
  missingSectionMessage?: string;
  duplicateSectionMessage?: string;
  outOfOrderMessage?: string;
  unknownHeadingMessage?: string;
  insertedSummaryPrefix?: string;
}

export interface DocSchemaPluginOptions {
  schemas?: DocSchemaDefinition[];
  defaultSchemaId?: string;
  enableRealtime?: boolean;
  debounceMs?: number;
  maxIssues?: number;
  labels?: DocSchemaLabels;
  normalizeText?: (value: string) => string;
}

export interface DocSchemaRuntimeState {
  activeSchemaId: string | null;
  activeSchemaLabel: string | null;
  realtimeEnabled: boolean;
  issues: DocSchemaIssue[];
  headingCount: number;
  recognizedHeadingCount: number;
  missingCount: number;
  lastRunAt: string | null;
}

export type TranslationWorkflowIssueType =
  | "missing-target"
  | "token-mismatch"
  | "untranslated"
  | "length-out-of-range";
export type TranslationWorkflowIssueSeverity = "error" | "warning" | "info";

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
  panelAriaLabel?: string;
  sourceLocaleLabel?: string;
  targetLocaleLabel?: string;
  validateText?: string;
  captureSourceText?: string;
  lockSelectedText?: string;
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
  targetPreviewLabel?: string;
  helperText?: string;
  shortcutText?: string;
  readonlySegmentMessage?: string;
  sourceCapturedMessage?: string;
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
  labels?: TranslationWorkflowLabels;
  normalizeText?: (value: string) => string;
  /** The document in the source language, matched segment by segment. Default: the text the editor opens with. */
  sourceHtml?: string;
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

export interface MentionItem {
  id: string;
  label: string;
  value?: string;
  meta?: string;
}

export interface MentionApiRequestContext {
  query: string;
  trigger: string;
  limit: number;
  signal: AbortSignal;
}

export interface MentionApiConfig {
  url: string;
  method?: string;
  headers?: Record<string, string> | ((ctx: MentionApiRequestContext) => Record<string, string>);
  credentials?: RequestCredentials;
  mode?: RequestMode;
  cache?: RequestCache;
  queryParam?: string;
  triggerParam?: string;
  limitParam?: string;
  staticParams?: Record<string, string>;
  body?: Record<string, unknown> | BodyInit | ((ctx: MentionApiRequestContext) => Record<string, unknown> | BodyInit | undefined);
  buildRequest?: (ctx: MentionApiRequestContext) => { url: string; init?: RequestInit };
  responseType?: "json" | "text";
  responsePath?: string;
  mapItem?: (raw: unknown, index: number) => MentionItem | null;
  transformResponse?: (response: unknown, ctx: MentionApiRequestContext) => MentionItem[];
  debounceMs?: number;
  timeoutMs?: number;
  onError?: (error: unknown, ctx: MentionApiRequestContext) => void;
}

export interface MentionPluginOptions {
  triggerChars?: string[];
  minChars?: number;
  maxQueryLength?: number;
  maxSuggestions?: number;
  items?: MentionItem[];
  api?: MentionApiConfig;
  search?: (query: string, trigger: string) => MentionItem[] | Promise<MentionItem[]>;
  itemRenderer?: (item: MentionItem, query: string) => string;
  emptyStateText?: string;
  noResultsText?: string;
  loadingText?: string;
  insertSpaceAfterMention?: boolean;
  /** Shown when `search` or `api` fails. */
  errorText?: string;
}

export interface SlashCommandActionContext {
  editor: HTMLElement;
  editorRoot: HTMLElement;
  query: string;
  trigger: string;
  executeCommand: (command: string, value?: any) => boolean;
  insertHTML: (html: string) => boolean;
}

export interface SlashCommandItem {
  id: string;
  label: string;
  description?: string;
  keywords?: string[];
  command?: string;
  commandValue?: any;
  insertHTML?: string;
  action?: (context: SlashCommandActionContext) => boolean | void | Promise<boolean | void>;
}

export interface SlashCommandsPluginOptions {
  triggerChar?: string;
  minChars?: number;
  maxQueryLength?: number;
  maxSuggestions?: number;
  requireBoundary?: boolean;
  includeDefaultItems?: boolean;
  items?: SlashCommandItem[];
  itemRenderer?: (item: SlashCommandItem, query: string) => string;
  emptyStateText?: string;
  panelLabel?: string;
}

export interface Template {
  id: string;
  name: string;
  category: string;
  html: string;
  description?: string;
  preview?: string;
  tags?: string[];
}

export type MarkdownShortcutRule =
  | "heading"
  | "bulletList"
  | "orderedList"
  | "checklist"
  | "blockquote"
  | "horizontalRule"
  | "codeBlock"
  | "bold"
  | "italic"
  | "inlineCode"
  | "strikethrough"
  | "paste"
  | "typography";

export interface MarkdownShortcutsPluginOptions {
  /** Turn single shortcuts off or on. All are on except `typography`. `paste` is pasting Markdown as formatted content. */
  rules?: Partial<Record<MarkdownShortcutRule, boolean>>;
  /** Heading levels `#` can make. Default 1 to 6. */
  headingLevels?: number[];
  /** Backspace right after a shortcut puts back what you typed. Default true. */
  undoWithBackspace?: boolean;
}

export interface FindOptions {
  /** Match upper and lower case exactly. Default false. */
  matchCase?: boolean;
  /** Only match whole words: "cat" does not match inside "concatenate". Default false. */
  wholeWord?: boolean;
  /** Read the query as a JavaScript regular expression; the replacement can use `$1`, `$<name>` and `$&`. */
  regex?: boolean;
  /**
   * Give the replacement the case of the text it replaces: "cat" -> "dog" turns "Cat" into "Dog" and "CAT" into
   * "DOG". Default false.
   */
  preserveCase?: boolean;
  /** Stop after this many matches. Default 5000. */
  maxMatches?: number;
}

export interface TextMatch {
  /** A live range over the matched text. */
  range: Range;
  /** The matched text (non-breaking spaces read as spaces). */
  text: string;
}

export interface FindResult {
  matches: TextMatch[];
  /** True when the search stopped at `maxMatches`. */
  truncated: boolean;
  /** Set when the query is not a valid regular expression. */
  error?: string;
}

export interface TocLabels {
  /** The toolbar button, and the name of a list without a title for screen readers. */
  name: string;
  /** The title a new list starts with. */
  title: string;
  empty: string;
  titleField: string;
  levelsField: string;
  /** "Heading 1 to 3". */
  levels: (depth: number) => string;
  numbered: string;
  remove: string;
  cancel: string;
  save: string;
}

export interface TocOptions {
  /** The line above the list; '' for none. */
  title?: string;
  /** The deepest heading level to list, 1 to 6. Default 3. */
  depth?: number;
  /** Number the entries. Default false. */
  numbered?: boolean;
}

export interface TocPluginOptions extends TocOptions {
  /** Put before the ids given to headings, for a page where "features" may already be the id of something else. */
  idPrefix?: string;
  /** Text for other languages. */
  labels?: Partial<TocLabels>;
}

export interface TocEntry {
  /** The heading's id: what a link to it needs. */
  id: string;
  /** The heading as text, on one line. */
  text: string;
  level: number;
  element: HTMLElement;
}

export interface TocEntriesOptions {
  /** The deepest heading level to list, 1 to 6. Default 3. */
  depth?: number;
  /** Put before the ids given to headings. */
  idPrefix?: string;
}

/** What checking an address on the web found. `moved` still works, at a new address. `unknown` says nothing either way. */
export type LinkStatus = 'ok' | 'broken' | 'moved' | 'unknown';

export type LinkReason =
  /** The site answers, and has no such page (404, 410). */
  | 'not-found'
  /** There is no site with this name. */
  | 'no-site'
  /** The site's server turns connections away. */
  | 'refused'
  /** The site's certificate is not valid: browsers show a warning in place of the page. */
  | 'certificate'
  | 'timeout'
  /** The site does not let programs look (401, 403, 429). */
  | 'denied'
  /** The site has a problem of its own just now (500 and up). */
  | 'site-error'
  /** An address inside a private network, or on an unusual port, which the server does not visit. */
  | 'private'
  | 'failed';

export interface LinkCheckResult {
  url: string;
  status: LinkStatus;
  reason?: LinkReason;
  /** The HTTP status, when there was an answer. */
  code?: number;
  /** Where a `moved` page is now. */
  location?: string;
}

export type LinkIssueKind =
  /** No address at all, or only "#". */
  | 'empty'
  /** Not an address a browser can open: "htp://", "www.example.com", "https://example". */
  | 'address'
  /** Runs code instead of opening a page. */
  | 'unsafe'
  /** "#name", and nothing in the document has that name. */
  | 'anchor'
  /** Only works on the writer's own computer or network. */
  | 'local'
  /** Not an email address, or not a phone number. */
  | 'contact';

export interface AddressIssue {
  kind: LinkIssueKind;
  /** What the writer most likely meant. */
  suggestion?: string;
}

export interface LinkIssue extends AddressIssue {
  link: HTMLAnchorElement;
  /** The address as it is written in the document. */
  href: string;
}

export interface LinkCheckerLabels {
  name: string;
  issues: Record<LinkIssueKind | 'broken' | 'moved' | 'unknown', string>;
  /** Added to `broken` and `unknown`. */
  reasons: Record<LinkReason, string>;
  /** The link's own words. */
  text: (text: string, count: number) => string;
  noText: string;
  address: string;
  change: string;
  /** Puts the suggested address in place of the wrong one. */
  use: (address: string) => string;
  removeLink: string;
  open: string;
  checkAgain: string;
  checking: (done: number, total: number) => string;
  summary: (problems: number, links: number) => string;
  none: string;
  noneHelp: string;
  noLinks: string;
  /** When no `check` is set. */
  notVisited: string;
  checkFailed: string;
  fixed: string;
}

export type LinkCheck = (urls: string[], options: { signal: AbortSignal }) => Promise<LinkCheckResult[]>;

export interface LinkCheckerPluginOptions {
  /**
   * Finds out whether addresses on the web work, which a web page is not allowed to do itself. Either the address of
   * an endpoint on your server that takes `{ urls }` and answers `{ results }` (`@editora/link-checker/server` has
   * one), or a function. Without it the panel finds the problems that show in the document alone.
   */
  check?: string | LinkCheck;
  /** Where the document will be published. With it, addresses such as /pricing are checked too. */
  baseUrl?: string;
  /** Text for other languages. */
  labels?: Partial<LinkCheckerLabels>;
}

export interface FindReplaceLabels {
  panel: string;
  find: string;
  replace: string;
  previous: string;
  next: string;
  close: string;
  matchCase: string;
  wholeWord: string;
  regex: string;
  /** The replace field's toggle: the replacement takes the case of each match. */
  preserveCase: string;
  replaceOne: string;
  replaceAll: string;
  noResults: string;
  count: (current: number, total: number, truncated: boolean) => string;
  invalidRegex: string;
  replaced: (count: number) => string;
}

export interface FindReplacePluginOptions {
  /** Text for the panel, for other languages. */
  labels?: Partial<FindReplaceLabels>;
  /** Stop counting at this many matches. Default 5000. */
  maxMatches?: number;
  /** Cmd/Ctrl+F in the editor opens the panel instead of the browser's find bar. Default true. */
  captureBrowserFind?: boolean;
}

export interface FindReplaceParams extends FindOptions {
  /** The text to find. */
  find?: string;
  /** The text to replace it with. */
  replace?: string;
}

/** Every match of `query` in `root`, as live ranges. */
export function findInElement(root: Element, query: string, options?: FindOptions): FindResult;
/** Replaces every match of `query` in `root` and returns how many were replaced. */
export function replaceAllInElement(root: Element, query: string, replacement: string, options?: FindOptions): number;

export interface FormatPainterPluginOptions {
  ignoredFormats?: string[];
  keepActiveAfterMouseApply?: boolean;
}

export interface FormatPainterSnapshot {
  inline: {
    marks: Partial<Record<"bold" | "italic" | "underline" | "strikethrough", boolean>>;
    styles: Record<string, string>;
  };
  block: {
    tagName: string;
    styles: Record<string, string>;
    attrs: Record<string, string>;
  } | null;
  list: {
    tagName: "ul" | "ol";
    styles: Record<string, string>;
    attrs: Record<string, string>;
    itemAttrs: Record<string, string>;
  } | null;
  table: {
    table: {
      styles: Record<string, string>;
      attrs: Record<string, string>;
    } | null;
    cell: {
      styles: Record<string, string>;
      attrs: Record<string, string>;
    } | null;
  } | null;
  ignoredFormats: string[];
}

export function HeadingPlugin(): Plugin;
export function BoldPlugin(): Plugin;
export function ItalicPlugin(): Plugin;
export function UnderlinePlugin(): Plugin;
export function StrikethroughPlugin(): Plugin;
export function ListPlugin(): Plugin;
export function ChecklistPlugin(): Plugin;
export function HistoryPlugin(): Plugin;
export function LinkPlugin(): Plugin;
export function BlockquotePlugin(): Plugin;
export function ClearFormattingPlugin(): Plugin;
export function CodePlugin(): Plugin;
export function TablePlugin(): Plugin;
export function FontSizePlugin(): Plugin;
export function FontFamilyPlugin(): Plugin;
export function FormatPainterPlugin(options?: FormatPainterPluginOptions): Plugin;
export function MarkdownShortcutsPlugin(options?: MarkdownShortcutsPluginOptions): Plugin;
/** A list of links to the headings, which follows them as they are edited. Commands: insertToc, updateToc, removeToc. */
export function TocPlugin(options?: TocPluginOptions): Plugin;
/** The headings of a document in order, for a list of your own. Headings without an id get one. */
export function tableOfContents(root: Element, options?: TocEntriesOptions): TocEntry[];
/** A panel that lists links that do not work, and changes or removes them. Command: toggleLinkChecker. */
export function LinkCheckerPlugin(options?: LinkCheckerPluginOptions): Plugin;
/** The links in `root` whose address cannot be right, without visiting any of them. */
export function findLinkIssues(root: Element): LinkIssue[];
export function FindReplacePlugin(options?: FindReplacePluginOptions): Plugin;
export function TextAlignmentPlugin(): Plugin;
export function TextColorPlugin(): Plugin;
export function BackgroundColorPlugin(): Plugin;
export function LineHeightPlugin(): Plugin;
export function IndentPlugin(): Plugin;
export function DirectionPlugin(): Plugin;
export function CapitalizationPlugin(): Plugin;
export interface MathPluginOptions {
  /**
   * Where KaTeX's font files come from: the URL of a folder holding them (KaTeX's `dist/fonts`, served by you), or
   * `false` to load none. By default they come from jsDelivr, and only when a formula is shown.
   */
  fonts?: string | false;
}
export function MathPlugin(options?: MathPluginOptions): Plugin;
export function SpecialCharactersPlugin(): Plugin;
export function EmojisPlugin(): Plugin;
export function EmbedIframePlugin(): Plugin;
export function AnchorPlugin(): Plugin;
export interface CollaborationUser {
  name: string;
  color: string;
}
export interface CollaborationPluginOptions {
  /** y-websocket server URL. Without this, a `provider` or `allowPublicDemoServer` the plugin connects to nothing. */
  websocketUrl?: string;
  /** Sync through the public Yjs demo server. Anyone who knows the room name can read and edit it: for demos only. */
  allowPublicDemoServer?: boolean;
  /** Room name shared by everyone editing the same document, or a function of the editor's element. */
  roomName?: string | ((editorElement: HTMLElement) => string);
  userName?: string;
  userColor?: string;
  /** A token your backend signs, or a function that fetches one, for a server that checks who may do what. */
  token?: string | (() => string | Promise<string>);
  /** How the token reaches the server: in the handshake's protocol header (default) or as a query parameter. */
  tokenTransport?: "protocol" | "query";
  /** What this user may do. Shapes this client only; the server enforces the real rule. */
  role?: "viewer" | "reviewer" | "editor";
  /** A `Y.Doc` you already have. */
  doc?: object;
  /** A `WebsocketProvider` you already have. */
  provider?: object;
}
export function CollaborationPlugin(options?: CollaborationPluginOptions): Plugin;
export function MentionPlugin(options?: MentionPluginOptions): Plugin;
export function TrackChangesPlugin(options?: TrackChangesPluginOptions): Plugin;
export function VersionDiffPlugin(options?: VersionDiffPluginOptions): Plugin;
export function ConditionalContentPlugin(options?: ConditionalContentPluginOptions): Plugin;
export interface ConditionalAudience {
  context?: Record<string, unknown>;
  audience?: string | string[];
  locale?: string | string[];
  evaluateCondition?: (condition: string, context: Record<string, unknown>) => boolean;
}
/** The document as one reader gets it: blocks replaced by what applies. On a server pass a `document`. */
export function resolveConditionalContent(html: string, reader?: ConditionalAudience & { document?: Document }): string;
export function DataBindingPlugin(options?: DataBindingPluginOptions): Plugin;
export interface DataBindingFormatOptions {
  locale?: string;
  numberFormatOptions?: Intl.NumberFormatOptions;
  dateFormatOptions?: Intl.DateTimeFormatOptions;
}
/** The document with the values filled in. On a server pass a `document`. */
export function resolveDataBindings(html: string, data: Record<string, unknown>, options?: DataBindingFormatOptions & { document?: Document }): string;
export function ContentRulesPlugin(options?: ContentRulesPluginOptions): Plugin;
export function CitationsPlugin(options?: CitationsPluginOptions): Plugin;
export function ApprovalWorkflowPlugin(options?: ApprovalWorkflowPluginOptions): Plugin;
export function PIIRedactionPlugin(options?: PIIRedactionPluginOptions): Plugin;
export function SmartPastePlugin(options?: SmartPastePluginOptions): Plugin;
export function BlocksLibraryPlugin(options?: BlocksLibraryPluginOptions): Plugin;
export function DocSchemaPlugin(options?: DocSchemaPluginOptions): Plugin;
export function TranslationWorkflowPlugin(options?: TranslationWorkflowPluginOptions): Plugin;
export function SlashCommandsPlugin(options?: SlashCommandsPluginOptions): Plugin;

// ── Media manager ────────────────────────────────────────────────────────────────────────────
/** What an upload reports while it runs. `fraction` is 0..1. */
export interface UploadProgress {
  loaded: number;
  total: number;
  fraction: number;
}

export interface UploadContext {
  /** Aborted when the person cancels or closes the dialog; stop, and reject with an AbortError. */
  signal?: AbortSignal;
  onProgress?: (progress: UploadProgress) => void;
}

export interface MediaItem {
  id: string;
  name: string;
  type: 'image' | 'video' | 'audio' | 'file';
  /** The address the document will point at: an https URL, or a data URL when nothing is configured. */
  src: string;
  size: number;
  width?: number;
  height?: number;
  duration?: number;
  mime: string;
  createdAt: number;
  metadata: Record<string, any>;
  thumbnailUrl?: string;
  /** The description kept with the file in the library, offered as the alt text when it is inserted. */
  alt?: string;
}

export interface MediaQuery {
  page?: number;
  limit?: number;
  /** Free-text search over names and alt text. */
  search?: string;
  type?: MediaItem['type'];
  folderId?: string | null;
  /** The order of the listing (default `newest`). A provider that cannot sort may ignore it. */
  sort?: 'newest' | 'oldest' | 'name';
}

export interface MediaPage {
  items: MediaItem[];
  total: number;
}

/** What can be changed about a file that is already in the library. */
export interface MediaUpdate {
  name?: string;
  alt?: string;
}

/**
 * Where media goes and where the library comes from. Only `upload` is required; with `list` the picker has a library.
 */
export interface MediaProvider {
  readonly name?: string;
  upload(file: File, context: UploadContext): Promise<MediaItem>;
  list?(query?: MediaQuery, context?: { signal?: AbortSignal }): Promise<MediaPage>;
  update?(id: string, updates: MediaUpdate): Promise<void>;
  delete?(id: string): Promise<void>;
}

/** The shortest way to plug in a backend: receive the file, report progress, resolve with the URL. */
export type MediaUploadHandler = (
  file: File,
  context: UploadContext,
) => Promise<string | { url: string; thumbnailUrl?: string; width?: number; height?: number; id?: string; name?: string }>;

/** A photo from a stock service, as the picker shows it. */
export interface StockPhoto {
  id: string;
  thumbnailUrl: string;
  url: string;
  width?: number;
  height?: number;
  /** What it shows, offered as the alt text. */
  description?: string;
  author?: string;
  authorUrl?: string;
  sourceUrl?: string;
}

/** Photos from a service such as Unsplash: you write `search` (calling your own backend); the picker shows a Stock tab. */
export interface StockProvider {
  name: string;
  search(
    query: { search: string; page: number; limit: number },
    context: { signal?: AbortSignal },
  ): Promise<{ items: StockPhoto[]; total?: number }>;
  /** The credit put under an inserted photo; by default "Photo by <author> on <name>". `false` for none. */
  caption?: false | ((photo: StockPhoto) => string | null);
}

/** Describe a picture for people who cannot see it. The result fills the alt text field; it is never inserted on its own. */
export type AltTextGenerator = (
  image: { src: string; name?: string },
  context: { signal?: AbortSignal },
) => Promise<string>;

/** What a link embeds as a player. */
export interface EmbedSpec {
  provider: string;
  label: string;
  /** Always https. */
  src: string;
  /** Width over height. */
  aspectRatio: number;
  id: string;
}

/** A service whose links can be embedded (YouTube and Vimeo are built in). `parse` must return an https address. */
export interface EmbedProvider {
  id: string;
  label: string;
  parse(url: URL): { src: string; id: string; aspectRatio?: number } | null;
}

export interface MediaManagerConfig {
  /** A complete provider. Wins over everything below. */
  provider?: MediaProvider;
  /** Upload callback; wrapped into a provider. Wins over `apiUrl`. */
  uploadHandler?: MediaUploadHandler;
  /** Base URL of a REST backend. Without it, and without a provider, files become data URLs. */
  apiUrl?: string;
  apiEndpoints?: { upload?: string; library?: string; delete?: string };
  /** Extra request headers (authentication). */
  headers?: Record<string, string>;
  /** Send cookies with the upload request. */
  withCredentials?: boolean;
  /** Name of the multipart field that carries the file. Default `file`. */
  uploadFieldName?: string;
  /** Insert a data URL when an upload fails, instead of showing the error. Off by default. */
  fallbackToBase64?: boolean;
  /** More links that can be embedded as a player. */
  embedProviders?: EmbedProvider[];
  /** Photos from a stock service: adds a Stock tab to the image picker. */
  stockProvider?: StockProvider;
  /** Adds a Suggest button next to the alt text field. */
  generateAltText?: AltTextGenerator;
  /** Insert media as `<figure>` that can be aligned and captioned (default). `false` inserts a bare `<img>`/`<video>`. */
  wrapInFigure?: boolean;
  /** Put an Audio button in the toolbar. Off by default. */
  audio?: boolean;
  /** Upload images, videos and audio that are pasted or dropped into the editor (default `true`). */
  uploadOnPaste?: boolean;
  /** Keep a library of what is uploaded from this browser (IndexedDB) for providers that cannot list. Default `true`. */
  localLibrary?: boolean;
  /** Scale down and re-encode large JPEG, PNG and WebP files before they are stored. Off by default. */
  optimizeImages?: boolean | { maxWidth?: number; quality?: number; format?: 'keep' | 'webp' | 'jpeg' };
  /** Maximum file size in bytes (checked on the result when `optimizeImages` is on). */
  maxFileSize?: number;
  /** Allowed MIME types; `image/*` style wildcards work. */
  allowedTypes?: string[];
}

export class MediaUploadError extends Error {
  readonly code: 'too-large' | 'type-not-allowed' | 'aborted' | 'network' | 'server' | 'invalid-response';
  readonly status?: number;
  constructor(code: MediaUploadError['code'], message: string, status?: number);
}

export function createBase64Provider(): MediaProvider;
export function createCallbackProvider(handler: MediaUploadHandler): MediaProvider;
export function createRestProvider(options: {
  uploadUrl: string;
  libraryUrl?: string;
  deleteUrl?: string;
  headers?: () => Record<string, string>;
  withCredentials?: boolean;
  fieldName?: string;
}): MediaProvider;

/** What a pasted link or iframe snippet embeds, or `null` when no provider knows it. */
export function parseEmbedUrl(input: string, extra?: EmbedProvider[]): EmbedSpec | null;

/** Entries for `SlashCommandsPlugin({ items })`: `/image`, `/audio`, `/video`. */
export const mediaSlashItems: Array<{ id: string; label: string; description?: string; command: string; keywords?: string[] }>;

export function MediaManagerPlugin(config?: Partial<MediaManagerConfig>): Plugin;
export function setMediaManagerConfig(config: Partial<MediaManagerConfig>): void;
export function getMediaManagerConfig(): MediaManagerConfig;
// ─────────────────────────────────────────────────────────────────────────────────────────────

export function DocumentManagerPlugin(options?: Partial<DocumentManagerConfig>): Plugin;
export function setDocumentManagerConfig(config: Partial<DocumentManagerConfig>): void;
export function getDocumentManagerConfig(): DocumentManagerConfig;

export function PreviewPlugin(): Plugin;
export function FullscreenPlugin(): Plugin;
export function PrintPlugin(): Plugin;
export function PageBreakPlugin(): Plugin;
export function FootnotePlugin(): Plugin;
export function CodeSamplePlugin(): Plugin;
export function MergeTagPlugin(options?: MergeTagPluginOptions): Plugin;
export function TemplatePlugin(): Plugin;
export const PREDEFINED_TEMPLATES: Template[];
export function addCustomTemplate(template: Template): boolean;
export function getAllTemplates(): Template[];
export function getTemplatesByCategory(category: string): Template[];
export function getTemplateCategories(): string[];
export function searchTemplates(query: string): Template[];
export function sanitizeTemplate(html: string): string;
export function validateTemplate(template: Template): boolean;
export interface CommentUser {
  /** Your own id for the person. When it is set on both the user and a comment's author, only that person can edit or delete the comment. */
  id?: string;
  name: string;
  /** URL of a picture (http, https, a data:image URL or a path on the page). Without one, or if it fails to load, the initials are shown. */
  avatar?: string;
}
export interface CommentReplyData {
  id: string;
  author: CommentUser;
  text: string;
  createdAt: string;
  editedAt?: string;
}
/** One discussion. Store it as it is and give it back with `setCommentThreads` or `initialThreads`. */
export interface CommentThread {
  id: string;
  /** The `id` of the highlighted span in the document. Missing for a note about the whole document. */
  anchorId?: string;
  /** The text that was selected when the thread was started. */
  quote?: string;
  author: CommentUser;
  text: string;
  createdAt: string;
  editedAt?: string;
  resolved: boolean;
  resolvedAt?: string;
  resolvedBy?: CommentUser;
  replies: CommentReplyData[];
}
export type CommentsChangeReason = 'create' | 'reply' | 'edit' | 'resolve' | 'reopen' | 'delete' | 'document';
export interface CommentsChange {
  reason: CommentsChangeReason;
  threadId?: string;
}
export interface CommentsOptions {
  /** Who is commenting. New comments, replies and resolutions are signed with this. Default: `{ name: 'User' }`. */
  currentUser?: CommentUser | string;
  /** Threads to show when the editor starts, for example the ones you saved with the document. */
  initialThreads?: CommentThread[];
  /**
   * Keep the comments in the browser's localStorage under this key: they are saved after every change and loaded
   * when the editor starts (they win over `initialThreads` when something is stored). The key must be yours alone,
   * one per document: editors that share a key share their comments. Only the comments are kept: save the
   * document's HTML as well (for example with the editor's `autosave`), or the highlights they belong to are gone.
   */
  storageKey?: string;
  /** Called after every change to the comments, with all of them. Store them here. */
  onChange?: (threads: CommentThread[], change: CommentsChange) => void;
  /** Whether `user` may edit or delete something `author` wrote. By default people can change their own comments when both have an id, and anyone can change anything when there are no ids. */
  canModify?: (author: CommentUser, user: CommentUser) => boolean;
}
export function CommentsPlugin(options?: CommentsOptions): Plugin;
/** The comments of one editor as plain data to store. `target` is the editor element or anything inside it. */
export function getCommentThreads(target: Element): CommentThread[];
/** Show these threads in an editor in place of the ones it has. Does not call `onChange`. */
export function setCommentThreads(target: Element, threads: CommentThread[]): void;
/** Add or replace a single thread that arrived while the editor is open, without disturbing what the person is typing. Returns false when `thread` cannot be used. Does not call `onChange`. */
export function upsertCommentThread(target: Element, thread: CommentThread): boolean;
/** Take away a single thread that was deleted elsewhere. Returns false when the editor has no such thread. Does not call `onChange`. */
export function removeCommentThread(target: Element, threadId: string): boolean;
/** Give an editor the options `CommentsPlugin(options)` takes, when the plugin cannot know which editor is its own. */
export function configureComments(target: Element, options: CommentsOptions): void;
/** The part of a `Y.Map` that `shareCommentThreads` uses. */
export interface SharedCommentsMap {
  get(key: string): unknown;
  set(key: string, value: unknown): unknown;
  delete(key: string): void;
  keys(): IterableIterator<string>;
  observe(handler: (event: { keysChanged: Set<string>; transaction: { origin: unknown } }) => void): void;
  unobserve(handler: (event: { keysChanged: Set<string>; transaction: { origin: unknown } }) => void): void;
}
/** The part of a `Y.Doc` that `shareCommentThreads` uses: pass the `Y.Doc` you give the collaboration plugin. */
export interface SharedCommentsDoc {
  getMap(name?: string): SharedCommentsMap | any;
  transact(change: () => void, origin?: unknown): void;
}
export interface ShareCommentThreadsOptions {
  /** Name of the `Y.Map` in the document. Default `editora-comments`. */
  mapName?: string;
}
/** Shares an editor's comment threads (replies, resolved state) through a Yjs document, both ways, until the returned function is called. A thread leaves the document only when someone deletes it. */
export function shareCommentThreads(editor: Element, doc: SharedCommentsDoc, options?: ShareCommentThreadsOptions): () => void;
/** What the spell checker asks of a dictionary. */
export interface SpellCheckDictionary {
  /** True when the word is spelled correctly. The word comes as it is written, with "'" for any apostrophe. */
  has(word: string): boolean;
  /** Words to offer instead, best first. */
  suggest?(word: string): string[];
}
/** A dictionary, or just its words with the commonest first. */
export type SpellCheckDictionarySource = SpellCheckDictionary | Iterable<string>;
export interface SpellCheckPluginOptions {
  /** Words to accept as well: product names, terms of the trade. */
  words?: Iterable<string>;
  /** Another dictionary in place of the built-in English one, or a function that loads it. */
  dictionary?: SpellCheckDictionarySource | (() => SpellCheckDictionarySource | Promise<SpellCheckDictionarySource>);
  /** The language of the dictionary. Text marked with another `lang` is not checked. Default `'en'`. */
  language?: string;
  /** Where "Add to dictionary" keeps words in localStorage; `null` to keep them only until the page is reloaded. */
  storageKey?: string | null;
  /** Called with each word added to the dictionary. */
  onAddWord?: (word: string) => void;
}
export function SpellCheckPlugin(options?: SpellCheckPluginOptions): Plugin;
/** Options for the accessibility checker; the same as `checkContent` in `@editora/content-a11y`. */
export interface A11yCheckerPluginOptions {
  /** Turn rules off, or change how serious they are: `{ 'heading-long': 'off', 'link-url-text': 'error' }`. */
  rules?: Record<string, 'off' | 'error' | 'warning' | 'info'>;
  /** The highest heading level content may use, e.g. `2` when the page title is the h1. */
  minHeadingLevel?: number;
  /** Alt text longer than this is reported. Default 150 characters. */
  maxAltLength?: number;
  /** The page background, for contrast. Default `#ffffff`. */
  background?: string;
  /** More link texts to treat as meaningless, e.g. in other languages. */
  genericLinkText?: string[];
  /** File extensions a link should announce. */
  fileTypes?: string[];
  /** Your own wording for a rule's message, by rule id. */
  messages?: Record<string, string>;
}
export function A11yCheckerPlugin(options?: A11yCheckerPluginOptions): Plugin;

export function setGlobalApiConfig(config: Partial<ApiConfig>): void;
export function getGlobalApiConfig(): ApiConfig;
export function getGlobalApiHeaders(): Record<string, string>;
export function buildApiUrl(baseUrl: string, path: string): string;
