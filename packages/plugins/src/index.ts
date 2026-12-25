// Native plugins (29 total - no React dependencies)
// ParagraphPlugin removed - paragraph option now in HeadingPlugin dropdown
export { HeadingPlugin } from '../heading/src/index';
export { BoldPlugin } from '../bold/src/index';
export { ItalicPlugin } from '../italic/src/index';
export { UnderlinePlugin } from '../underline/src/index';
export { StrikethroughPlugin } from '../strikethrough/src/index';
export { ListPlugin } from '../list/src/index';
export { ChecklistPlugin } from '../checklist/src/index';
export { HistoryPlugin } from '../history/src/index';
export { LinkPlugin } from '../link/src/index';
export { BlockquotePlugin } from '../blockquote/src/index';
export { ClearFormattingPlugin } from '../clear-formatting/src/index';
export { CodePlugin } from '../code/src/index';
export { TablePlugin } from '../table/src/index';
export { FontSizePlugin } from '../font-size/src/index';
export {
  FormatPainterPlugin,
  type FormatPainterPluginOptions,
  type FormatPainterSnapshot,
} from '../format-painter/src/index';
export { FontFamilyPlugin } from '../font-family/src/index';
export { TextAlignmentPlugin } from '../text-alignment/src/index';
export { TextColorPlugin } from '../text-color/src/index';
export { BackgroundColorPlugin } from '../background-color/src/index';
export { LineHeightPlugin } from '../line-height/src/index';
export { IndentPlugin } from '../indent/src/index';
export { DirectionPlugin } from '../direction/src/index';
export { CapitalizationPlugin } from '../capitalization/src/index';
export { MathPlugin } from '../math/src/index';
export { SpecialCharactersPlugin } from '../special-characters/src/index';
export { EmojisPlugin } from '../emojis/src/index';
export { EmbedIframePlugin } from '../embed-iframe/src/index';
export { AnchorPlugin } from '../anchor/src/index';
export {
  MentionPlugin,
  type MentionItem,
  type MentionPluginOptions,
  type MentionApiConfig,
  type MentionApiRequestContext,
} from '../mentions/src/index';
export { TrackChangesPlugin, type TrackChangesPluginOptions } from '../track-changes/src/index';
export {
  VersionDiffPlugin,
  type VersionDiffMode,
  type VersionDiffLabels,
  type VersionDiffPluginOptions,
  type VersionDiffOpenArgs,
} from '../version-diff/src/index';
export {
  ConditionalContentPlugin,
  resolveConditionalContent,
  type ConditionalAudience,
  type ConditionalContentPluginOptions,
  type ConditionalContentLabels,
  type ConditionalBlockConfig,
  type ConditionalContentDialogArgs,
} from '../conditional-content/src/index';
export {
  DataBindingPlugin,
  resolveDataBindings,
  type DataBindingFormatOptions,
  type DataBindingPluginOptions,
  type DataBindingTokenConfig,
  type DataBindingDialogArgs,
  type DataBindingFormat,
  type DataBindingApiConfig,
  type DataBindingApiRequestContext,
  type DataBindingLabels,
} from '../data-binding/src/index';
export {
  ContentRulesPlugin,
  type ContentRulesPluginOptions,
  type ContentRuleIssue,
  type ContentRulesSeverity,
  type ContentRulesLabels,
  type ContentRulesContext,
  type ContentRuleDefinition,
} from '../content-rules/src/index';
export {
  CitationsPlugin,
  type CitationStyle,
  type CitationRecord,
  type CitationInput,
  type CitationsLabels,
  type CitationsPluginOptions,
} from '../citations/src/index';
export {
  ApprovalWorkflowPlugin,
  type ApprovalStatus,
  type ApprovalComment,
  type ApprovalSignoff,
  type ApprovalWorkflowState,
  type ApprovalWorkflowLabels,
  type ApprovalWorkflowPluginOptions,
} from '../approval-workflow/src/index';
export {
  PIIRedactionPlugin,
  type PIIRedactionType,
  type PIIRedactionSeverity,
  type PIIFinding,
  type PIIRedactionStats,
  type PIIRedactionLabels,
  type PIIRedactionDetectorConfig,
  type PIIRedactionPluginOptions,
} from '../pii-redaction/src/index';
export {
  SmartPastePlugin,
  type SmartPasteProfile,
  type SmartPasteSource,
  type SmartPasteLabels,
  type SmartPasteProfileOptions,
  type SmartPastePluginOptions,
  type SmartPasteReport,
} from '../smart-paste/src/index';
export {
  BlocksLibraryPlugin,
  type BlocksLibraryItem,
  type BlocksLibraryItemInput,
  type BlocksLibraryLabels,
  type BlocksLibraryRequestContext,
  type BlocksLibraryPluginOptions,
  type BlocksLibraryRuntimeState,
} from '../blocks-library/src/index';
export {
  DocSchemaPlugin,
  type DocSchemaIssueType,
  type DocSchemaIssueSeverity,
  type DocSchemaIssue,
  type DocSchemaSection,
  type DocSchemaDefinition,
  type DocSchemaLabels,
  type DocSchemaPluginOptions,
  type DocSchemaRuntimeState,
} from '../doc-schema/src/index';
export {
  TranslationWorkflowPlugin,
  type TranslationWorkflowIssueType,
  type TranslationWorkflowIssueSeverity,
  type TranslationWorkflowIssue,
  type TranslationWorkflowSegment,
  type TranslationWorkflowSegmentState,
  type TranslationWorkflowLocaleRule,
  type TranslationWorkflowLabels,
  type TranslationWorkflowPluginOptions,
  type TranslationWorkflowRuntimeState,
} from '../translation-workflow/src/index';
export {
  SlashCommandsPlugin,
  type SlashCommandsPluginOptions,
  type SlashCommandItem,
  type SlashCommandActionContext,
} from '../slash-commands/src/index';

// Regular plugins (with React components - 13 total)
export { MediaManagerPlugin, setMediaManagerConfig, getMediaManagerConfig, mediaSlashItems, parseEmbedUrl } from '../media-manager/src/index';
export {
  createBase64Provider,
  createCallbackProvider,
  createRestProvider,
  MediaUploadError,
} from '../media-manager/src/index';
export type {
  MediaManagerConfig,
  AltTextGenerator,
  EmbedProvider,
  EmbedSpec,
  StockPhoto,
  StockProvider,
  MediaItem,
  MediaPage,
  MediaProvider,
  MediaQuery,
  MediaUploadHandler,
  UploadContext,
  UploadProgress,
} from '../media-manager/src/index';
export { DocumentManagerPlugin, setDocumentManagerConfig, getDocumentManagerConfig } from '../document-manager/src/index';
export type { DocumentManagerConfig } from '../document-manager/src/index';
export { PreviewPlugin } from "../preview/src/index";
export { FullscreenPlugin } from '../fullscreen/src/index';
export { PrintPlugin } from '../print/src/index';
export { PageBreakPlugin } from '../page-break/src/index';
export { FootnotePlugin } from '../footnote/src/index';
export {
  MarkdownShortcutsPlugin,
  type MarkdownShortcutRule,
  type MarkdownShortcutsPluginOptions,
} from '../markdown-shortcuts/src/index';
export {
  FindReplacePlugin,
  findInElement,
  replaceAllInElement,
  type FindReplaceLabels,
  type FindReplaceParams,
  type FindReplacePluginOptions,
  type FindOptions,
  type FindResult,
  type TextMatch,
} from '../find-replace/src/index';
export {
  TocPlugin,
  tableOfContents,
  type TocEntriesOptions,
  type TocEntry,
  type TocLabels,
  type TocOptions,
  type TocPluginOptions,
} from '../toc/src/index';
export {
  LinkCheckerPlugin,
  findLinkIssues,
  type AddressIssue,
  type LinkCheck,
  type LinkCheckerLabels,
  type LinkCheckerPluginOptions,
  type LinkCheckResult,
  type LinkIssue,
  type LinkIssueKind,
  type LinkReason,
  type LinkStatus,
} from '../link-checker/src/index';
export { CodeSamplePlugin } from '../code-sample/src/index';
export {
  MergeTagPlugin,
  type MergeTagItem,
  type MergeTagCategory,
  type MergeTagDialogOptions,
  type MergeTagPluginOptions,
} from '../merge-tag/src/index';
export {
  TemplatePlugin,
  PREDEFINED_TEMPLATES,
  addCustomTemplate,
  getAllTemplates,
  getTemplatesByCategory,
  getTemplateCategories,
  searchTemplates,
  sanitizeTemplate,
  validateTemplate,
  type Template,
} from '../template/src/index';
export {
  CommentsPlugin,
  getCommentThreads,
  setCommentThreads,
  upsertCommentThread,
  removeCommentThread,
  configureComments,
  shareCommentThreads,
  type ShareCommentThreadsOptions,
  type SharedCommentsDoc,
  type SharedCommentsMap,
  type CommentReplyData,
  type CommentThread,
  type CommentUser,
  type CommentsChange,
  type CommentsChangeReason,
  type CommentsOptions,
} from '../comments/src/index';
export { CollaborationPlugin, type CollaborationPluginOptions, type CollaborationUser } from '../collaboration/src/index';
export { SpellCheckPlugin } from '../spell-check/src/index';
export { A11yCheckerPlugin } from '../a11y-checker/src/index';

// Shared API configuration for all plugins
export { setGlobalApiConfig, getGlobalApiConfig, getGlobalApiHeaders, buildApiUrl } from './shared-config';
export type { ApiConfig } from './shared-config';
