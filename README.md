<div align="center">
  <img src="images/editora_logo_blocks.svg" alt="Editora logo" width="96" height="auto">

  <h1>Editora</h1>

  <p><strong>Open-source building blocks for writing apps: an accessible rich text editor, document tools and a UI kit.</strong><br>
  Comments, track changes, Word import and export, PDF export and Word paste cleanup are free here, not paid add-ons.<br>
  React, Vue, Angular, Svelte or plain HTML. MIT licensed: no license key, no editor-load limits.</p>

  <p>
    <a href="https://www.npmjs.com/package/@editora/core"><img alt="npm version" src="https://img.shields.io/npm/v/@editora/core?label=%40editora%2Fcore&color=cb3837"></a>
    <a href="https://github.com/ajaykr089/Editora/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/ajaykr089/Editora/ci.yml?branch=main&label=CI"></a>
    <a href="./LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-blue"></a>
    <img alt="Written in TypeScript" src="https://img.shields.io/badge/TypeScript-ready-3178c6">
    <a href="https://github.com/ajaykr089/Editora/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/ajaykr089/Editora?style=flat"></a>
  </p>

  <p>
    <a href="https://stackblitz.com/github/ajaykr089/Editora/tree/main/examples/stackblitz?file=src/App.jsx"><strong>Try it in your browser</strong></a> ·
    <a href="https://docs.editorakit.dev/">Docs</a> ·
    <a href="https://editorakit.dev/">Web demo</a> ·
    <a href="https://storybook.editorakit.dev/">Storybook</a> ·
    <a href="https://github.com/ajaykr089/Editora/releases">Releases</a> ·
    <a href="https://dev.to/ajaykr089/every-web-developer-should-try-editora-at-least-once-heres-why-2cag">Why try Editora</a> ·
    <a href="https://www.npmjs.com/org/editora">npm</a>
  </p>

  <img src="images/editora-demo.gif" alt="Editing a document in Editora: typing, bold and italic, editing a table cell, and the toolbar's overflow menu" width="760">
</div>

## Quick start

Start a new app with the editor already set up (or a whole React, Vue, Angular, Svelte or Express app around it):

```bash
npm create editora@latest
```

Or add it to the React app you have:

```bash
npm install @editora/react @editora/core @editora/plugins @editora/themes react react-dom
```

```tsx
import { useState } from 'react';
import { EditoraEditor } from '@editora/react';
import {
  BoldPlugin,
  HeadingPlugin,
  HistoryPlugin,
  ItalicPlugin,
  LinkPlugin,
  ListPlugin,
  UnderlinePlugin,
} from '@editora/plugins/lite';

import '@editora/themes/themes/default.css';
import '@editora/plugins/styles.css';

// Create the plugins once, outside the component (or with useMemo), so the editor is not rebuilt on every render.
const plugins = [
  HeadingPlugin(),
  BoldPlugin(),
  ItalicPlugin(),
  UnderlinePlugin(),
  ListPlugin(),
  LinkPlugin(),
  HistoryPlugin(),
];

const toolbar = {
  items: ['undo', 'redo', 'heading', 'bold', 'italic', 'underline', 'link', 'bullist', 'numlist'],
};

export default function App() {
  const [html, setHtml] = useState('<h2>Launch briefing</h2><p>Start writing, or paste something in.</p>');

  return (
    <EditoraEditor
      value={html}
      onChange={setHtml}
      plugins={plugins}
      toolbar={toolbar}
      placeholder="Start writing..."
    />
  );
}
```

Add plugins and the toolbar grows with them. The same editor is available as a web component for plain HTML, Vue, Angular and Svelte (`@editora/core`). **Free alternative to TinyMCE, Quill, Draft.js and Slate:** see an [honest comparison, including when not to use Editora](https://docs.editorakit.dev/docs/getting-started/alternatives).

Also available: a [CodeSandbox](https://codesandbox.io/p/github/ajaykr089/editora-codesandbox/main) and an [editor example](https://qjr47y-5173.csb.app/editora-editor).

## What's in Editora

The editor is where Editora started, but it is one part of the project now. Every package is published separately under `@editora/*`, so you install only what you use.

| Group | Packages |
|---|---|
| **Editors** | [`core`](packages/core/README.md) (framework-agnostic editor and web component) · [`react`](packages/react/README.md) · [`plugins`](packages/plugins/README.md) · [`themes`](packages/themes/README.md) · [`markdown-editor`](packages/markdown-editor/README.md) · [`light-code-editor`](packages/light-code-editor/README.md) |
| **Document tools** (work with any editor) | [`docx`](packages/docx/README.md) (read and write Word) · [`pdf`](packages/pdf/README.md) (tagged PDF/UA output) · [`email-html`](packages/email-html/README.md) · [`rich-text-convert`](packages/rich-text-convert/README.md) (Tiptap, Lexical, Slate, Portable Text, Markdown and more) · [`paste-cleaner`](packages/paste-cleaner/README.md) · [`content-a11y`](packages/content-a11y/README.md) |
| **AI and authorship** | [`agent`](packages/agent/README.md) (models and MCP clients edit through suggestions) · [`ai-review`](packages/ai-review/README.md) (accept or reject AI rewrites) · [`authorship`](packages/authorship/README.md) (who or what wrote each passage) |
| **UI kit** | [`ui-core`](packages/ui-core/README.md) (web components) · [`ui-react`](packages/ui-react/README.md) · [`ui-editor`](packages/ui-editor/README.md) · [`ui-sortable`](packages/ui-sortable/README.md) · [`toast`](packages/editora-toast/README.md) · [`workflow`](packages/workflow/README.md) (workflow builder) · [`icons`](packages/icons/README.md) · [`react-icons`](packages/react-icons/README.md) |
| **Tooling** | [`cli`](packages/cli/README.md) · [`ui-testing`](packages/ui-testing/README.md) · [`codemods`](packages/codemods/README.md) |

## 🚀 Why Editora? Free where other editors charge

The features teams usually end up paying for in an editor are free plugins and packages here, under the MIT license:

| You need | Other editors (December 2026) | Editora |
|---|---|---|
| Comments on the text | TinyMCE Professional plan, CKEditor collaboration add-on, Tiptap paid plans | Free [comments plugin](https://docs.editorakit.dev/docs/plugins/comments) |
| Track changes (suggested edits) | TinyMCE Enterprise or add-on, CKEditor collaboration add-on | Free track changes plugin |
| Word import and export | TinyMCE add-on from $39 a month, Tiptap paid plans | Free [`@editora/docx`](packages/docx/README.md) |
| PDF export | TinyMCE add-on from $29 a month | Free [`@editora/pdf`](packages/pdf/README.md), tagged for accessibility |
| Clean pastes from Word and Google Docs | TinyMCE PowerPaste (Professional plan) | Free [`@editora/paste-cleaner`](packages/paste-cleaner/README.md) |
| No license key or load metering | TinyMCE and CKEditor 5 meter editor loads on paid plans | None |

All 36 TinyMCE premium plugins, with what Editora has and doesn't have: [TinyMCE premium plugins, free alternatives](https://docs.editorakit.dev/docs/compare/tinymce-premium-plugins-free-alternatives). Guides: [Next.js](https://docs.editorakit.dev/docs/tutorials/nextjs-rich-text-editor), [Vue](https://docs.editorakit.dev/docs/tutorials/vue-rich-text-editor), [HTML forms (Laravel, Django, Rails)](https://docs.editorakit.dev/docs/tutorials/html-rich-text-editor), [comments and track changes in React](https://docs.editorakit.dev/docs/tutorials/react-editor-comments-track-changes).

### ✨ Best Free Features
- **58 Free Plugins**: Tables, comments, track changes, media manager, accessibility checker, math, mentions and more
- **33+ Keyboard Shortcuts**: Professional editing speed
- **Accessible**: keyboard navigation, screen reader labels and an accessibility checker
- **Open Source**: MIT licensed
- **No Subscriptions**: no paywalls, no license key, no editor-load limits

### Core Editing
- ✅ **Rich Text Formatting**: Bold, italic, underline, strikethrough
- ✅ **Headings**: H1-H6 with proper semantic structure
- ✅ **Lists**: Ordered and unordered lists with nesting
- ✅ **Blockquotes**: Quoted content blocks
- ✅ **Links**: URL management with validation
- ✅ **Media**: An [advanced media manager](packages/plugins/media-manager/README.md) for images, video, audio and embeds: library, uploads, image editing, captions
- ✅ **Tables**: Full table editing with resize and merge
- ✅ **Code Blocks**: Syntax highlighting for 30+ languages
- ✅ **History**: Undo/redo with configurable depth
- ✅ **Status Bar**: Real-time cursor position, word/character counts, and selection info

### Enterprise Features (All Free)
- ✅ **Security**: XSS protection, HTML sanitization, content validation
- ✅ **Performance**: Transaction batching, memory management, monitoring
- ✅ **Theming**: CSS variables, light/dark themes, runtime switching
- ✅ **Accessibility**: keyboard navigation, screen reader labels, and an accessibility checker for the content
- ✅ **TypeScript**: Full type safety and IntelliSense
- ✅ **Framework Agnostic**: Core works with any framework

### Developer Experience
- ✅ **Plugin Architecture**: Everything is modular and extensible
- ✅ **Clean APIs**: Intuitive hooks and component interfaces
- ✅ **Modern Stack**: React 18, TypeScript 5, modern build tools
- ✅ **Tree Shaking**: Optimized bundle sizes
- ✅ **SSR Compatible**: Next.js and server-side rendering support
- ✅ **500+ Ready-to-Use Icons**: Generic UI icons, product icons, and logo icons via `@editora/icons` and `@editora/react-icons`

## 📸 Features Overview

<div align="center">
  <img src="images/features-overview-1.png" alt="Rich Text Formatting" width="400" style="margin: 10px;">
  <img src="images/features-overview-2.png" alt="Advanced Tables" width="400" style="margin: 10px;">
  <br>
  <img src="images/features-overview-3.png" alt="Code Syntax Highlighting" width="400" style="margin: 10px;">
  <img src="images/features-overview-4.png" alt="The Media window: a library of pictures with a details panel and an upload under way" width="400" style="margin: 10px;">
  <br>
  <img src="images/features-overview-5.png" alt="Accessibility Checker" width="400" style="margin: 10px;">
  <img src="images/features-overview-6.png" alt="Theme Support" width="400" style="margin: 10px;">
  <br>
  <img src="images/features-overview-7.png" alt="Plugin Architecture" width="400" style="margin: 10px;">
  <img src="images/features-overview-8.png" alt="Performance Monitoring" width="400" style="margin: 10px;">
</div>

## 🖼️ Advanced Media Manager

Images, video, audio and embedded players go through one **Media** window instead of a bare file picker. It works with no backend at all (files stay in the document, and a library of what you uploaded is kept in the browser), and with your own storage through one function or a full provider.

<div align="center">
  <img src="packages/plugins/media-manager/docs/images/media-library.png" alt="The Media window: sources on the left, a grid of pictures with filter pills, a video with its length, an upload at 64 percent, and a details panel with alt text, Edit and Alt" width="900" style="border-radius: 8px; box-shadow: 0 4px 8px rgba(0,0,0,0.1);">
  <p><em>Library, upload progress inside the grid, and a details panel with alt text, caption, Edit and Alt</em></p>
</div>

- **One window for all media**: Library, Upload, From URL, Stock photos and Embed (YouTube and Vimeo) in a sidebar; All / Images / Video / Audio pills; search, sort and a grid or list layout.
- **Uploads you can see**: drop or paste files anywhere in the window and they appear in the grid with their own progress, cancel and retry. Paste or drop a picture straight into the document and it gets a placeholder where it will land.
- **Edit in place**: rotate, flip, crop to a shape, scale and re-encode with the built-in image editor, and keep the original.
- **Accessible by design**: alt text with a "decorative" switch and an optional **Alt** button that calls your own description service, captions as real `<figure><img><figcaption>`, keyboard control of the grid, the toolbar and resizing.
- **Bring your own backend**: `uploadHandler(file, { onProgress, signal })`, a `provider` with `list`, `update` and `delete`, or the REST API in [`api/`](api). Stock photo services plug in the same way.
- **Everywhere**: touch handles, a bottom sheet on phones, light and dark themes, tested in Chromium, Firefox and WebKit.

<div align="center">
  <img src="packages/plugins/media-manager/docs/images/media-in-editor.png" alt="A captioned picture selected in the document, with its toolbar for alignment, size, caption, edit and replace, and resize handles at the corners" width="440">
  <img src="packages/plugins/media-manager/docs/images/media-image-editor.png" alt="The image editor with a 16 to 9 crop box over a picture" width="440">
  <br>
  <img src="packages/plugins/media-manager/docs/images/media-list.png" alt="The library as a list, with two pictures chosen and Insert as gallery offered" width="440">
  <img src="packages/plugins/media-manager/docs/images/media-phone-dark.png" alt="The Media window on a phone in the dark theme" width="180">
</div>

```ts
import { MediaManagerPlugin } from "@editora/plugins";

MediaManagerPlugin({
  uploadHandler: async (file, { onProgress, signal }) => (await myUpload(file, onProgress, signal)).url,
  optimizeImages: { maxWidth: 1600, quality: 0.85 },
});
```

See the [media manager guide](packages/plugins/media-manager/README.md) for providers, stock photos, suggested alt text, galleries and the REST API.

## 📦 Installation

```bash
npm install @editora/react @editora/core @editora/plugins @editora/themes react react-dom
```

Minimal React setup (no optional plugin/theme bundles):

```bash
npm install @editora/react @editora/core react react-dom
```

Bundle-size note:
Choose the import strategy based on your use case:
- `@editora/plugins` for the full catalog
- `@editora/plugins/lite` for common/core plugins
- `@editora/plugins/enterprise` for advanced/specialized workflows
- Per-plugin subpaths (for example `@editora/plugins/bold`, `@editora/plugins/spell-check`) for the smallest bundles

All three entry paths (`full`, `lite`, `enterprise`) are completely free and fully customizable.

### Enterprise Plugin Preset (`@editora/plugins/enterprise`)

Use the enterprise preset when you need advanced workflows (all free + customizable):

- Collaboration/workflow: `MentionPlugin`, `TrackChangesPlugin`, `VersionDiffPlugin`, `CommentsPlugin`, `ApprovalWorkflowPlugin`
- Validation/compliance: `ContentRulesPlugin`, `DocSchemaPlugin`, `A11yCheckerPlugin`, `SpellCheckPlugin`, `PIIRedactionPlugin`
- Structured/dynamic authoring: `ConditionalContentPlugin`, `DataBindingPlugin`, `MergeTagPlugin`, `TemplatePlugin`, `CitationsPlugin`
- Automation/productivity: `SmartPastePlugin`, `SlashCommandsPlugin`, `BlocksLibraryPlugin`, `TranslationWorkflowPlugin`
- Manager-backed advanced plugins: `MediaManagerPlugin`, `DocumentManagerPlugin`

## 🤖 AI-Ready Metadata

- **LLM Index:** [llms.txt](./llms.txt)
- **LLM Full Guide:** [llms-full.txt](./llms-full.txt)
- **Canonical Inventory:** [COMPONENT_INVENTORY.md](./COMPONENT_INVENTORY.md)
- **Component Registry:** [components.json](./components.json)
- **Registry Schema:** [components.schema.json](./components.schema.json)
- **Regenerate Registry:** `npm run generate:components`

### CLI Quick Add

New project: `npm create editora@latest` ([create-editora](./packages/create-editora/README.md)). In a project you have:

```bash
npx @editora/cli add button
npx @editora/cli add modal
npx @editora/cli add datatable
npx @editora/cli add editor
npx @editora/cli add toast
npx @editora/cli add accordion
npx @editora/cli add ui-select
```

## 🏗️ Architecture

### Package Structure
```
packages/
├── core/              # Framework-agnostic editor engine
├── react/             # React integration layer
├── plugins/           # 11 modular plugins
│   ├── bold/         # Text formatting
│   ├── italic/
│   ├── heading/
│   ├── paragraph/
│   ├── history/      # Undo/redo
│   ├── list/         # Bullet/numbered lists
│   ├── blockquote/
│   ├── table/        # Advanced tables
│   ├── image/        # Upload & management
│   ├── link/         # URL management
│   ├── codeblock/    # Syntax highlighting
├── themes/           # Theming system
└── performance/      # Optimization utilities
```

### Core Concepts

#### Plugin-First Architecture
Everything is a plugin - from basic formatting to advanced features. This ensures:
- **Modularity**: Easy to add/remove features
- **Maintainability**: Isolated concerns
- **Extensibility**: Custom plugins without core changes
- **Performance**: Lazy loading and tree shaking

#### Immutable State Management
- **Transaction-Based**: All changes are atomic
- **Structural Sharing**: Efficient memory usage
- **Undo/Redo**: Built-in history management
- **Collaboration Ready**: CRDT-compatible architecture

#### Schema-Driven Content
- **AST-Based**: Documents as JSON-serializable trees
- **Type Safety**: Runtime validation
- **Extensibility**: Custom node and mark types
- **Serialization**: HTML ↔ JSON conversion

## 💻 Usage

### Basic Setup

```typescript
import { EditoraEditor } from '@editora/react';

import "@editora/themes/themes/default.css";
import {
  BoldPlugin,
  ItalicPlugin,
  HeadingPlugin,
  HistoryPlugin
} from '@editora/plugins';

function MyEditor() {
  const [content, setContent] = useState('<p>Start writing...</p>');

  return (
    <EditoraEditor
      value={content}
      onChange={setContent}
      plugins={[
        BoldPlugin(),
        ItalicPlugin(),
        HeadingPlugin(),
        HistoryPlugin()
      ]}
    />
  );
}
```

### Status Bar Configuration

Editora includes a comprehensive status bar that displays real-time editing information.

```typescript
function EditorWithStatusBar() {
  return (
    <EditoraEditor
      statusbar={true}
      plugins={[
        BoldPlugin(),
        ItalicPlugin(),
        HeadingPlugin(),
        HistoryPlugin()
      ]}
    />
  );
}
```

#### Status Bar Features
- **Left Section**: Cursor position (Ln X, Col Y) and selection information
- **Right Section**: Word count, character count, and line count
- **Real-time Updates**: Information updates as you type and move the cursor
- **Selection Tracking**: Shows selected character and word counts when text is selected

#### Web Component Status Bar

```html
<editora-editor
  statusbar="true"
  plugins="bold italic underline history"
  toolbar-items="bold italic underline | undo redo"
>
  <p>Start editing to see status bar updates...</p>
</editora-editor>
```

### Advanced Configuration

```typescript
import { EditoraEditor } from '@editora/react';
import { MediaManagerPlugin, TablePlugin } from '@editora/plugins';
import { createPerformanceMonitor } from '@editora/performance';

const mediaPlugin = MediaManagerPlugin({
  uploadUrl: '/api/upload',
  maxSize: 5 * 1024 * 1024, // 5MB
  allowedTypes: ['image/jpeg', 'image/png']
});

const tablePlugin = TablePlugin();
const monitor = createPerformanceMonitor();

function AdvancedEditor() {
  return (
    <EditoraEditor
      plugins={[mediaPlugin, tablePlugin]}
      onInit={(editor) => {
        // Performance monitoring
        monitor.startOperation('editor-init');
        monitor.endOperation();
      }}
    />
  );
}
```

### Web Component Usage

Editora provides a framework-agnostic web component that works with any JavaScript framework or vanilla HTML.

```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Editora Web Component</title>
  <script type="module" src="https://cdn.jsdelivr.net/npm/@editora/core/dist/webcomponent.js"></script>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@editora/core/dist/webcomponent.min.css">
</head>
<body>
  <editora-editor
    plugins="bold italic underline history"
    toolbar-items="bold italic underline | undo redo"
    height="300"
  >
    <p>Start editing your content here...</p>
  </editora-editor>

  <script>
    // Access the editor programmatically
    const editor = document.querySelector('editora-editor');
    
    // Get content
    const content = editor.innerHTML;
    
    // Set content
    editor.innerHTML = '<p>New content</p>';
    
    // Get API for advanced operations
    const api = editor.getAPI();
    if (api) {
      console.log('Editor content:', api.getContent());
    }
  </script>
</body>
</html>
```

#### Web Component Attributes

- `plugins`: Space-separated list of plugin names (e.g., "bold italic underline history")
- `toolbar-items`: Space-separated toolbar configuration with `|` for groups
- `height`: Editor height in pixels
- `placeholder`: Placeholder text when editor is empty

#### Available Plugins

All 37+ native plugins are available: `bold`, `italic`, `underline`, `strikethrough`, `link`, `table`, `list`, `history`, `heading`, `blockquote`, `code`, `textColor`, `backgroundColor`, `fontSize`, `fontFamily`, `textAlignment`, `indent`, `image`, `anchor`, `embedIframe`, `math`, `specialCharacters`, `emojis`, `a11yChecker`, `comments`, `fullscreen`, and more.

## 🌐 Web Component Demo

<div align="center">
  <img src="images/features-overview-1.png" alt="Web Component Interface" width="600" style="border-radius: 8px; box-shadow: 0 4px 8px rgba(0,0,0,0.1);">
  <p><em>Editora Web Component - Framework Agnostic Rich Text Editing</em></p>
</div>

```typescript
import '@editora/themes'; // Base theme
import '@editora/themes/dark.css'; // Dark theme
import { setGlobalTheme } from '@editora/themes';

// Apply dark theme
setGlobalTheme('dark');
```

## 🎨 Theme Comparison

<div align="center">
  <img src="images/theme-comparison.png" alt="Light vs Dark Theme Comparison" width="800" style="border-radius: 8px; box-shadow: 0 4px 8px rgba(0,0,0,0.1);">
  <p><em>Editora supports both light and dark themes with seamless switching</em></p>
</div>

### Security Integration

```typescript
import { defaultSanitizer, ContentValidator } from '@editora/core';

// Sanitize user input
const cleanContent = defaultSanitizer.sanitize(userInput);

// Validate content
const validation = ContentValidator.validateText(cleanContent);
if (!validation.valid) {
  console.warn('Security warnings:', validation.warnings);
}
```

## 🔌 Plugin API

### Creating Custom Plugins

```typescript
import { Plugin } from '@editora/core';

const myCustomPlugin: Plugin = {
  name: 'my-plugin',
  nodes: {
    highlight: {
      attrs: { color: { default: 'yellow' } },
      parseDOM: [{ tag: 'mark' }],
      toDOM: (mark) => ['mark', { style: `background: ${mark.attrs.color}` }, 0]
    }
  },
  commands: {
    toggleHighlight: (state, dispatch) => {
      // Implementation
      return true;
    }
  },
  toolbar: [{
    id: 'highlight',
    icon: '🖍️',
    label: 'Highlight',
    command: 'toggleHighlight'
  }],
  keybindings: {
    'Mod-Shift-H': 'toggleHighlight'
  }
};
```

## 🔌 Plugin Architecture

<div align="center">
  <img src="images/features-overview-7.png" alt="Plugin Architecture" width="600" style="border-radius: 8px; box-shadow: 0 4px 8px rgba(0,0,0,0.1);">
  <p><em>Modular Plugin System - Everything is a Plugin</em></p>
</div>
```

## 🎨 Customization

### CSS Variables

```css
:root {
  --rte-color-primary: #007bff;
  --rte-color-text-primary: #212529;
  --rte-font-family-base: 'Inter', sans-serif;
  /* 30+ customizable variables */
}
```

### Plugin Configuration

```typescript
const imagePlugin = MediaManagerPlugin({
  uploadUrl: '/api/upload',
  maxSize: 10 * 1024 * 1024,
  allowedTypes: ['image/jpeg', 'image/png', 'image/webp'],
  uploadFunction: async (file) => {
    // Custom upload logic
    return await uploadToCloud(file);
  }
});
```

## 🚀 Performance

### Optimization Features
- **Transaction Batching**: Group multiple operations
- **Debounced Updates**: UI responsiveness optimization
- **Memory Management**: Automatic cleanup and monitoring
- **Virtual Scrolling**: Large document support
- **Lazy Loading**: Plugin loading on demand

### Monitoring

```typescript
import { createPerformanceMonitor } from '@editora/performance';

const monitor = createPerformanceMonitor();

// Track operations
monitor.startOperation('render');
// ... operation
const metrics = monitor.endOperation();

console.log('Render time:', metrics.renderTime, 'ms');
console.log('Memory usage:', metrics.memoryUsage, 'MB');
```

## ⚡ Performance Monitoring

<div align="center">
  <img src="images/features-overview-8.png" alt="Performance Monitoring" width="600" style="border-radius: 8px; box-shadow: 0 4px 8px rgba(0,0,0,0.1);">
  <p><em>Built-in Performance Monitoring and Optimization</em></p>
</div>

## 🔒 Security

### Built-in Protections
- **HTML Sanitization**: Configurable tag/attribute filtering
- **URL Validation**: Protocol and domain checking
- **File Upload Security**: Size and type validation
- **XSS Prevention**: Content validation and filtering
- **DoS Protection**: Nesting and size limits

### Content Validation

```typescript
import { ContentValidator } from '@editora/core';

// Validate text content
const result = ContentValidator.validateText('<script>alert(1)</script>');
// result.valid = false, warnings include XSS detection

// Validate file uploads
const fileResult = ContentValidator.validateFile(file, {
  maxSize: 5 * 1024 * 1024,
  allowedTypes: ['image/jpeg', 'image/png']
});
```

## 🧪 Testing

```bash
# Run all tests
npm test

# Run specific package tests
npm test -- packages/core

# Run with coverage
npm run test:coverage
```

## 🧩 UI Components

Editora also ships a production UI component system through `@editora/ui-core` and `@editora/ui-react`, with everything you would reach for in shadcn/ui or Radix:

- **Over 150 components** as standard web components with React wrappers. New in 0.7–0.9: typography (`Heading`, `Text`, `Prose`), `Spinner`, `Kbd`, `CodeBlock`, `InputGroup`, `ButtonGroup`, `NativeSelect`, `Item`, `DataList`, `Carousel`, chat and AI components (`Message`, `MessageScroller`, `Attachment`, `Trace`, `Questionnaire`), and pie and radar charts.
- **21 headless hooks** (`useHeadlessSelect`, `useHeadlessDialog`, `useHeadlessCombobox`, `useHeadlessToaster` …) for your own markup and Tailwind classes, plus `asChild` on trigger parts.
- **Copy the source** the shadcn way: `npx @editora/cli add button --copy`, 13 copyable page **blocks** (`npx @editora/cli add block-pricing`), `editora diff` to keep copies up to date, and `editora registry build` for your own team registry.
- **Vue, Svelte and Angular:** a Custom Elements Manifest and typed templates for Vue and Svelte.
- **Theming:** a Tailwind preset, a theme builder, and dark mode tested on every story.

Start here: [What's new](https://docs.editorakit.dev/docs/whats-new) · [Tutorials](https://docs.editorakit.dev/docs/category/tutorials) · [Headless hooks](https://docs.editorakit.dev/docs/ui-react/headless) · [Blocks](https://docs.editorakit.dev/docs/ui-react/blocks) · [How it compares with shadcn/ui, MUI, Mantine and others](https://docs.editorakit.dev/docs/getting-started/ui-alternatives)

The latest Gantt planning workspace includes task, summary, and milestone bars; dependency links; drag/resize editing; baselines; critical tasks; split segments; keyboard selection; links you draw by dragging; a two-level time header with weekend and holiday shading; scheduling that pushes later tasks and a computed critical path; in-place rename and task creation; translatable labels; SVG export and printing; bar design variants; and row virtualization for large plans.

- **React package:** `@editora/ui-react`
- **Web Components package:** `@editora/ui-core`
- **Gantt demos:** https://qjr47y-5173.csb.app/gantt and https://storybook.editorakit.dev/?path=/story/ui-gantt--full-page-workspace

## 📚 API Documentation

### Core Classes
- **`EditorState`**: Immutable editor state with transactions
- **`Schema`**: Document structure definition
- **`Plugin`**: Extensible plugin base class
- **`Transaction`**: Atomic state changes

### React Components
- **`EditoraEditor`**: Main editor component
- **`Toolbar`**: Configurable button groups
- **`EditorContent`**: ContentEditable area

### Hooks
- **`useEditor`**: Access editor state and dispatch
- **`useCommand`**: Execute commands programmatically
- **`useSelection`**: Track selection changes

## 🤝 Contributing

### Development Setup

```bash
# Clone repository
git clone https://github.com/ajaykr089/Editora.git
cd Editora

# Install dependencies
npm install

# Start development
npm run dev

# Build packages
npm run build

# Run tests
npm test
```

### Plugin Development
1. Create plugin package in `packages/plugins/`
2. Implement plugin class extending base `Plugin`
3. Add schema extensions, commands, toolbar items
4. Write tests and documentation
5. Submit pull request

## 📄 License

MIT License - see [LICENSE](LICENSE) file for details.

**Versions and support:** each package follows its own version line; [what a release may change, the supported React, Node and browser versions, and how releases are tested and published](https://docs.editorakit.dev/docs/migration/versioning-and-releases). Releases from December 2026 on are published from GitHub Actions with npm provenance: check yours with `npm audit signatures`.

## 🙏 Acknowledgments

Built with modern web technologies:
- **React 18** - UI framework
- **TypeScript 5** - Type safety
- **Rollup** - Module bundling
- **Jest** - Testing framework
- **Lerna** - Monorepo task running
- **Changesets** - Versioning and publishing

Inspired by modern editor architecture and best practices.

---

## 📞 Support

- **Documentation**: [Editora Ecosystem](https://docs.editorakit.dev/)
- **Questions**: [GitHub Discussions](https://github.com/ajaykr089/Editora/discussions/categories/q-a), free
- **Bugs**: [GitHub Issues](https://github.com/ajaykr089/Editora/issues), free
- **Security problems**: report privately, see [SECURITY.md](SECURITY.md)
- **Paid help for your team** (integration, migration from TinyMCE or CKEditor, custom plugins, priority support):
  quoted per job (the quote is free) at [support@editorakit.dev](mailto:support@editorakit.dev), more on the [support page](https://editorakit.dev/support/)

---

**Rich Text Editor** - Enterprise-grade editing for modern web applications.
