/**
 * Plugin Loader Utility
 * Allows loading additional plugins after the core bundle is loaded
 */

/** Calls a plugin factory with its pluginConfig entry. Factories that take no options ignore it; calling them directly
 *  with an argument does not type-check. */
const withPluginConfig = (factory: (options?: any) => any, config?: any) => factory(config);

/**
 * Advanced plugin registry - loaded on demand
 */
const advancedPluginRegistry: Record<string, (config?: any) => Promise<any>> = {
  'codeSample': (config?: any) => import("../../../plugins/code-sample/src/CodeSamplePlugin.native").then(m => withPluginConfig(m.CodeSamplePlugin, config)),
  'checklist': (config?: any) => import("../../../plugins/checklist/src/ChecklistPlugin.native").then(m => withPluginConfig(m.ChecklistPlugin, config)),
  'textAlignment': (config?: any) => import("../../../plugins/text-alignment/src/TextAlignmentPlugin.native").then(m => withPluginConfig(m.TextAlignmentPlugin, config)),
  'indent': (config?: any) => import("../../../plugins/indent/src/IndentPlugin.native").then(m => withPluginConfig(m.IndentPlugin, config)),
  'direction': (config?: any) => import("../../../plugins/direction/src/DirectionPlugin.native").then(m => withPluginConfig(m.DirectionPlugin, config)),
  'textColor': (config?: any) => import("../../../plugins/text-color/src/TextColorPlugin.native").then(m => withPluginConfig(m.TextColorPlugin, config)),
  'backgroundColor': (config?: any) => import("../../../plugins/background-color/src/BackgroundColorPlugin.native").then(m => withPluginConfig(m.BackgroundColorPlugin, config)),
  'fontSize': (config?: any) => import("../../../plugins/font-size/src/FontSizePlugin.native").then(m => withPluginConfig(m.FontSizePlugin, config)),
  'fontFamily': (config?: any) => import("../../../plugins/font-family/src/FontFamilyPlugin.native").then(m => withPluginConfig(m.FontFamilyPlugin, config)),
  'formatPainter': (config?: any) => import("../../../plugins/format-painter/src/FormatPainterPlugin.native").then(m => withPluginConfig(m.FormatPainterPlugin, config)),
  'format-painter': (config?: any) => import("../../../plugins/format-painter/src/FormatPainterPlugin.native").then(m => withPluginConfig(m.FormatPainterPlugin, config)),
  'formatpainter': (config?: any) => import("../../../plugins/format-painter/src/FormatPainterPlugin.native").then(m => withPluginConfig(m.FormatPainterPlugin, config)),
  'lineHeight': (config?: any) => import("../../../plugins/line-height/src/LineHeightPlugin.native").then(m => withPluginConfig(m.LineHeightPlugin, config)),
  'capitalization': (config?: any) => import("../../../plugins/capitalization/src/CapitalizationPlugin.native").then(m => withPluginConfig(m.CapitalizationPlugin, config)),
  'link': (config?: any) => import("../../../plugins/link/src/LinkPlugin.native").then(m => withPluginConfig(m.LinkPlugin, config)),
  'table': (config?: any) => import("../../../plugins/table/src/TablePlugin.native").then(m => withPluginConfig(m.TablePlugin, config)),
  'trackChanges': (config?: any) => import("../../../plugins/track-changes/src/TrackChangesPlugin.native").then(m => withPluginConfig(m.TrackChangesPlugin, config)),
  'versionDiff': (config?: any) => import("../../../plugins/version-diff/src/VersionDiffPlugin.native").then(m => withPluginConfig(m.VersionDiffPlugin, config)),
  'version-diff': (config?: any) => import("../../../plugins/version-diff/src/VersionDiffPlugin.native").then(m => withPluginConfig(m.VersionDiffPlugin, config)),
  'versiondiff': (config?: any) => import("../../../plugins/version-diff/src/VersionDiffPlugin.native").then(m => withPluginConfig(m.VersionDiffPlugin, config)),
  'conditionalContent': (config?: any) => import("../../../plugins/conditional-content/src/ConditionalContentPlugin.native").then(m => withPluginConfig(m.ConditionalContentPlugin, config)),
  'conditional-content': (config?: any) => import("../../../plugins/conditional-content/src/ConditionalContentPlugin.native").then(m => withPluginConfig(m.ConditionalContentPlugin, config)),
  'conditionalcontent': (config?: any) => import("../../../plugins/conditional-content/src/ConditionalContentPlugin.native").then(m => withPluginConfig(m.ConditionalContentPlugin, config)),
  'dataBinding': (config?: any) => import("../../../plugins/data-binding/src/DataBindingPlugin.native").then(m => withPluginConfig(m.DataBindingPlugin, config)),
  'data-binding': (config?: any) => import("../../../plugins/data-binding/src/DataBindingPlugin.native").then(m => withPluginConfig(m.DataBindingPlugin, config)),
  'databinding': (config?: any) => import("../../../plugins/data-binding/src/DataBindingPlugin.native").then(m => withPluginConfig(m.DataBindingPlugin, config)),
  'docSchema': (config?: any) => import("../../../plugins/doc-schema/src/DocSchemaPlugin.native").then(m => withPluginConfig(m.DocSchemaPlugin, config)),
  'doc-schema': (config?: any) => import("../../../plugins/doc-schema/src/DocSchemaPlugin.native").then(m => withPluginConfig(m.DocSchemaPlugin, config)),
  'docschema': (config?: any) => import("../../../plugins/doc-schema/src/DocSchemaPlugin.native").then(m => withPluginConfig(m.DocSchemaPlugin, config)),
  'translationWorkflow': (config?: any) => import("../../../plugins/translation-workflow/src/TranslationWorkflowPlugin.native").then(m => withPluginConfig(m.TranslationWorkflowPlugin, config)),
  'translation-workflow': (config?: any) => import("../../../plugins/translation-workflow/src/TranslationWorkflowPlugin.native").then(m => withPluginConfig(m.TranslationWorkflowPlugin, config)),
  'translationworkflow': (config?: any) => import("../../../plugins/translation-workflow/src/TranslationWorkflowPlugin.native").then(m => withPluginConfig(m.TranslationWorkflowPlugin, config)),
  'contentRules': (config?: any) => import("../../../plugins/content-rules/src/ContentRulesPlugin.native").then(m => withPluginConfig(m.ContentRulesPlugin, config)),
  'content-rules': (config?: any) => import("../../../plugins/content-rules/src/ContentRulesPlugin.native").then(m => withPluginConfig(m.ContentRulesPlugin, config)),
  'contentrules': (config?: any) => import("../../../plugins/content-rules/src/ContentRulesPlugin.native").then(m => withPluginConfig(m.ContentRulesPlugin, config)),
  'citations': (config?: any) => import("../../../plugins/citations/src/CitationsPlugin.native").then(m => withPluginConfig(m.CitationsPlugin, config)),
  'citation': (config?: any) => import("../../../plugins/citations/src/CitationsPlugin.native").then(m => withPluginConfig(m.CitationsPlugin, config)),
  'approvalWorkflow': (config?: any) => import("../../../plugins/approval-workflow/src/ApprovalWorkflowPlugin.native").then(m => withPluginConfig(m.ApprovalWorkflowPlugin, config)),
  'approval-workflow': (config?: any) => import("../../../plugins/approval-workflow/src/ApprovalWorkflowPlugin.native").then(m => withPluginConfig(m.ApprovalWorkflowPlugin, config)),
  'approvalworkflow': (config?: any) => import("../../../plugins/approval-workflow/src/ApprovalWorkflowPlugin.native").then(m => withPluginConfig(m.ApprovalWorkflowPlugin, config)),
  'piiRedaction': (config?: any) => import("../../../plugins/pii-redaction/src/PIIRedactionPlugin.native").then(m => withPluginConfig(m.PIIRedactionPlugin, config)),
  'pii-redaction': (config?: any) => import("../../../plugins/pii-redaction/src/PIIRedactionPlugin.native").then(m => withPluginConfig(m.PIIRedactionPlugin, config)),
  'piiredaction': (config?: any) => import("../../../plugins/pii-redaction/src/PIIRedactionPlugin.native").then(m => withPluginConfig(m.PIIRedactionPlugin, config)),
  'smartPaste': (config?: any) => import("../../../plugins/smart-paste/src/SmartPastePlugin.native").then(m => withPluginConfig(m.SmartPastePlugin, config)),
  'smart-paste': (config?: any) => import("../../../plugins/smart-paste/src/SmartPastePlugin.native").then(m => withPluginConfig(m.SmartPastePlugin, config)),
  'smartpaste': (config?: any) => import("../../../plugins/smart-paste/src/SmartPastePlugin.native").then(m => withPluginConfig(m.SmartPastePlugin, config)),
  'blocksLibrary': (config?: any) => import("../../../plugins/blocks-library/src/BlocksLibraryPlugin.native").then(m => withPluginConfig(m.BlocksLibraryPlugin, config)),
  'blocks-library': (config?: any) => import("../../../plugins/blocks-library/src/BlocksLibraryPlugin.native").then(m => withPluginConfig(m.BlocksLibraryPlugin, config)),
  'blockslibrary': (config?: any) => import("../../../plugins/blocks-library/src/BlocksLibraryPlugin.native").then(m => withPluginConfig(m.BlocksLibraryPlugin, config)),
  'mentions': (config?: any) => import("../../../plugins/mentions/src/MentionPlugin.native").then(m => withPluginConfig(m.MentionPlugin, config)),
  'mention': (config?: any) => import("../../../plugins/mentions/src/MentionPlugin.native").then(m => withPluginConfig(m.MentionPlugin, config)),
  'anchor': (config?: any) => import("../../../plugins/anchor/src/AnchorPlugin.native").then(m => withPluginConfig(m.AnchorPlugin, config)),
  'embedIframe': (config?: any) => import("../../../plugins/embed-iframe/src/EmbedIframePlugin.native").then(m => withPluginConfig(m.EmbedIframePlugin, config)),
  'math': (config?: any) => import("../../../plugins/math/src/MathPlugin.native").then(m => withPluginConfig(m.MathPlugin, config)),
  'image': (config?: any) => import("../../../plugins/media-manager/src/MediaManagerPlugin.native").then(m => withPluginConfig(m.MediaManagerPlugin, config)),
  'mergeTag': (config?: any) => import("../../../plugins/merge-tag/src/MergeTagPlugin.native").then(m => withPluginConfig(m.MergeTagPlugin, config)),
  'pageBreak': (config?: any) => import("../../../plugins/page-break/src/PageBreakPlugin.native").then(m => withPluginConfig(m.PageBreakPlugin, config)),
  'print': (config?: any) => import("../../../plugins/print/src/PrintPlugin.native").then(m => withPluginConfig(m.PrintPlugin, config)),
  'preview': (config?: any) => import("../../../plugins/preview/src/PreviewPlugin.native").then(m => withPluginConfig(m.PreviewPlugin, config)),
  'specialCharacters': (config?: any) => import("../../../plugins/special-characters/src/SpecialCharactersPlugin.native").then(m => withPluginConfig(m.SpecialCharactersPlugin, config)),
  'slashCommands': (config?: any) => import("../../../plugins/slash-commands/src/SlashCommandsPlugin.native").then(m => withPluginConfig(m.SlashCommandsPlugin, config)),
  'slash-commands': (config?: any) => import("../../../plugins/slash-commands/src/SlashCommandsPlugin.native").then(m => withPluginConfig(m.SlashCommandsPlugin, config)),
  'spellCheck': (config?: any) => import("../../../plugins/spell-check/src/SpellCheckPlugin.native").then(m => withPluginConfig(m.SpellCheckPlugin, config)),
  'emojis': (config?: any) => import("../../../plugins/emojis/src/EmojisPlugin.native").then(m => withPluginConfig(m.EmojisPlugin, config)),
  'a11yChecker': (config?: any) => import("../../../plugins/a11y-checker/src/A11yCheckerPlugin.native").then(m => withPluginConfig(m.A11yCheckerPlugin, config)),
  'comments': (config?: any) => import("../../../plugins/comments/src/CommentsPlugin.native").then(m => withPluginConfig(m.CommentsPlugin, config)),
  'collaboration': (config?: any) => import("../../../plugins/collaboration/src/CollaborationPlugin.native").then(m => withPluginConfig(m.CollaborationPlugin, config)),
  'document-manager': (config?: any) => import("../../../plugins/document-manager/src/DocumentManagerPlugin.native").then(m => withPluginConfig(m.DocumentManagerPlugin, config)),
  'fullscreen': (config?: any) => import("../../../plugins/fullscreen/src/FullscreenPlugin.native").then(m => withPluginConfig(m.FullscreenPlugin, config)),
  'template': (config?: any) => import("../../../plugins/template/src/TemplatePlugin.native").then(m => withPluginConfig(m.TemplatePlugin, config)),
  'footnote': (config?: any) => import("../../../plugins/footnote/src/FootnotePlugin.native").then(m => withPluginConfig(m.FootnotePlugin, config)),
  'toc': (config?: any) => import("../../../plugins/toc/src/TocPlugin.native").then(m => withPluginConfig(m.TocPlugin, config)),
  'tableOfContents': (config?: any) => import("../../../plugins/toc/src/TocPlugin.native").then(m => withPluginConfig(m.TocPlugin, config)),
  'table-of-contents': (config?: any) => import("../../../plugins/toc/src/TocPlugin.native").then(m => withPluginConfig(m.TocPlugin, config)),
  'tableofcontents': (config?: any) => import("../../../plugins/toc/src/TocPlugin.native").then(m => withPluginConfig(m.TocPlugin, config)),
  'linkChecker': (config?: any) => import("../../../plugins/link-checker/src/LinkCheckerPlugin.native").then(m => withPluginConfig(m.LinkCheckerPlugin, config)),
  'link-checker': (config?: any) => import("../../../plugins/link-checker/src/LinkCheckerPlugin.native").then(m => withPluginConfig(m.LinkCheckerPlugin, config)),
  'linkchecker': (config?: any) => import("../../../plugins/link-checker/src/LinkCheckerPlugin.native").then(m => withPluginConfig(m.LinkCheckerPlugin, config)),
  'markdownShortcuts': (config?: any) => import("../../../plugins/markdown-shortcuts/src/MarkdownShortcutsPlugin.native").then(m => withPluginConfig(m.MarkdownShortcutsPlugin, config)),
  'markdown-shortcuts': (config?: any) => import("../../../plugins/markdown-shortcuts/src/MarkdownShortcutsPlugin.native").then(m => withPluginConfig(m.MarkdownShortcutsPlugin, config)),
  'markdownshortcuts': (config?: any) => import("../../../plugins/markdown-shortcuts/src/MarkdownShortcutsPlugin.native").then(m => withPluginConfig(m.MarkdownShortcutsPlugin, config)),
  'findReplace': (config?: any) => import("../../../plugins/find-replace/src/FindReplacePlugin.native").then(m => withPluginConfig(m.FindReplacePlugin, config)),
  'find-replace': (config?: any) => import("../../../plugins/find-replace/src/FindReplacePlugin.native").then(m => withPluginConfig(m.FindReplacePlugin, config)),
  'findreplace': (config?: any) => import("../../../plugins/find-replace/src/FindReplacePlugin.native").then(m => withPluginConfig(m.FindReplacePlugin, config)),
};

/**
 * Load additional plugins dynamically
 */
export async function loadPlugins(pluginNames: string[]): Promise<void> {
  const pluginLoader = (window as any).EditoraCore?.__globalPluginLoader ||
                      (window as any).Editora?.__globalPluginLoader;

  if (!pluginLoader) {
    console.warn('Editora plugin loader not found. Make sure to load the core bundle first.');
    return;
  }

  // Register advanced plugins if not already registered
  Object.entries(advancedPluginRegistry).forEach(([name, loader]) => {
    if (!pluginLoader.getRegisteredPluginNames().includes(name)) {
      pluginLoader.register(name, loader);
    }
  });

  // Load the requested plugins
  await pluginLoader.loadMultiple(pluginNames);
}

/**
 * Get available plugin names
 */
export function getAvailablePlugins(): string[] {
  return Object.keys(advancedPluginRegistry);
}

// Make it available globally
if (typeof window !== 'undefined') {
  (window as any).EditoraPlugins = {
    loadPlugins,
    getAvailablePlugins,
  };
}
