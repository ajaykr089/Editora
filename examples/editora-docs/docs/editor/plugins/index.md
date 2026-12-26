---
title: "@editora/plugins"
description: Plugin package for formatting, content insertion, workflow, and quality tooling.
keywords: [plugins, commands, formatting]
---

# @editora/plugins

Plugin package for formatting, content insertion, workflow, and quality tooling.

## Installation

```bash
npm i @editora/plugins @editora/core
```

```ts
import "@editora/plugins/styles.css";
```

## Quick Start

```ts
import { BoldPlugin, ItalicPlugin, HistoryPlugin } from "@editora/plugins";
import "@editora/plugins/styles.css";

const plugins = [BoldPlugin(), ItalicPlugin(), HistoryPlugin()];
```

## Live example

A wider stack from the root entry. Try the table, checklist, colors, emoji and special-character pickers, and the
math dialog.

```tsx live
function PluginStack() {
  const plugins = React.useMemo(
    () => [
      HeadingPlugin(),
      BoldPlugin(),
      ItalicPlugin(),
      UnderlinePlugin(),
      StrikethroughPlugin(),
      TextColorPlugin(),
      BackgroundColorPlugin(),
      TextAlignmentPlugin(),
      ListPlugin(),
      ChecklistPlugin(),
      BlockquotePlugin(),
      LinkPlugin(),
      TablePlugin(),
      EmojisPlugin(),
      SpecialCharactersPlugin(),
      MathPlugin(),
      ClearFormattingPlugin(),
      HistoryPlugin(),
    ],
    [],
  );

  return (
    <EditoraEditor
      plugins={plugins}
      defaultValue="<h2>Plugin stack</h2><p>Every button in the toolbar comes from a plugin in the list.</p>"
    />
  );
}
```

## Usage

Use root exports for fast integration, subpath exports for bundle control, `lite` for minimal stacks, and `enterprise` for advanced/specialized stacks.

## Examples

- Minimal stack: formatting + history
- Advanced stack: media, comments, spell-check, table, document manager
- Mixed stack with lazy-loaded heavy plugins

## API Reference

| Surface | Type | Notes |
| --- | --- | --- |
| Formatting/structure factories | Plugin exports | `HeadingPlugin`, `BoldPlugin`, `ItalicPlugin`, `UnderlinePlugin`, `StrikethroughPlugin`, `ListPlugin`, `ChecklistPlugin`, `BlockquotePlugin`, `CodePlugin`, `ClearFormattingPlugin`, `MarkdownShortcutsPlugin` |
| Typography/style factories | Plugin exports | `FontSizePlugin`, `FontFamilyPlugin`, `TextAlignmentPlugin`, `TextColorPlugin`, `BackgroundColorPlugin`, `LineHeightPlugin`, `IndentPlugin`, `DirectionPlugin`, `CapitalizationPlugin` |
| Content insertion factories | Plugin exports | `LinkPlugin`, `TablePlugin`, `MathPlugin`, `SpecialCharactersPlugin`, `EmojisPlugin`, `EmbedIframePlugin`, `AnchorPlugin`, `TocPlugin` |
| Workflow factories | Plugin exports | `HistoryPlugin`, `FindReplacePlugin`, `PreviewPlugin`, `FullscreenPlugin`, `PrintPlugin`, `PageBreakPlugin`, `CodeSamplePlugin`, `MergeTagPlugin`, `FootnotePlugin`, `TemplatePlugin` |
| Review factories | Plugin exports | `TrackChangesPlugin`, `VersionDiffPlugin`, `CommentsPlugin`, `MentionPlugin`, `ApprovalWorkflowPlugin`, `CollaborationPlugin` |
| Content check factories | Plugin exports | `A11yCheckerPlugin`, `LinkCheckerPlugin`, `SpellCheckPlugin`, `ContentRulesPlugin`, `DocSchemaPlugin`, `PIIRedactionPlugin`, `TranslationWorkflowPlugin` |
| Structured content and speed | Plugin exports | `ConditionalContentPlugin`, `DataBindingPlugin`, `BlocksLibraryPlugin`, `CitationsPlugin`, `SlashCommandsPlugin`, `SmartPastePlugin`, `FormatPainterPlugin` |
| Manager-backed factories | Plugin exports | `MediaManagerPlugin`, `DocumentManagerPlugin` |
| Manager config helpers | Functions | `setMediaManagerConfig`, `getMediaManagerConfig`, `setDocumentManagerConfig`, `getDocumentManagerConfig` |
| Global API config | Functions/types | `setGlobalApiConfig`, `getGlobalApiConfig`, `getGlobalApiHeaders`, `buildApiUrl`, `ApiConfig` |
| `@editora/plugins/lite` | Entry export | Lightweight subset focused on common commands |
| `@editora/plugins/enterprise` | Entry export | The 22 plugins for review, checks, structured content and files |
| Subpath exports | Package exports | Individual plugin paths (`@editora/plugins/<plugin-name>`) |
| `@editora/plugins/styles.css` | CSS export | Plugin UI styles for table toolbar, dialogs, and color pickers |

## Entry Paths

All entry paths are free and fully customizable.

- `@editora/plugins`: full plugin catalog
- `@editora/plugins/lite`: common/core plugin subset
- `@editora/plugins/enterprise`: advanced/specialized plugin subset
- `@editora/plugins/<plugin-name>`: targeted imports for strict bundle control

### What `enterprise` has

- `MentionPlugin`, `TrackChangesPlugin`, `VersionDiffPlugin`, `CommentsPlugin`, `ApprovalWorkflowPlugin`, `CollaborationPlugin`
- `A11yCheckerPlugin`, `SpellCheckPlugin`, `ContentRulesPlugin`, `DocSchemaPlugin`, `PIIRedactionPlugin`, `TranslationWorkflowPlugin`
- `ConditionalContentPlugin`, `DataBindingPlugin`, `MergeTagPlugin`, `TemplatePlugin`, `BlocksLibraryPlugin`, `CitationsPlugin`
- `SlashCommandsPlugin`, `SmartPastePlugin`, `MediaManagerPlugin`, `DocumentManagerPlugin`

What each one does, and where it stops, is in the [plugin directory](../../plugins/plugin-directory.md).

## Best Practices

- Keep plugin list aligned with toolbar command list.
- Validate undo/redo for structural plugins (checklist/table/page break/footnote).
- Lazy-load heavy dialog-driven plugins in large applications.

## Accessibility

Ensure every plugin dialog/panel is keyboard navigable and theme-consistent in both light/dark modes.

## Performance Notes

Prefer subpath imports, `@editora/plugins/lite`, or `@editora/plugins/enterprise` and split optional plugins by route/context to keep baseline bundles lean.
