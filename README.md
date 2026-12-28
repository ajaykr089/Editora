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

  <img src="images/editora-demo.gif" alt="Editing a document in Editora: typing, bold and italic, editing a table cell, and choosing a text colour" width="760">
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
| **Editors** | [`core`](packages/core/README.md) (framework-agnostic editor and web component) · [`react`](packages/react/README.md) · [`plugins`](packages/plugins/README.md) · [`themes`](packages/themes/README.md) · [`markdown-editor`](packages/markdown-editor/README.md) · [`light-code-editor`](packages/light-code-editor/README.md) · [`react-native-viewer`](packages/react-native-viewer/README.md) (shows saved content in React Native) · [`react-native-markdown`](packages/react-native-markdown/README.md) (Markdown and AI answers in React Native, as they are written) |
| **Document tools** (work with any editor) | [`docx`](packages/docx/README.md) (read and write Word) · [`pdf`](packages/pdf/README.md) (tagged PDF) · [`react-native-documents`](packages/react-native-documents/README.md) (Word, PDF and Markdown on a phone) · [`email-html`](packages/email-html/README.md) · [`rich-text-convert`](packages/rich-text-convert/README.md) (Tiptap, Lexical, Slate, Portable Text, Markdown and more) · [`paste-cleaner`](packages/paste-cleaner/README.md) · [`content-a11y`](packages/content-a11y/README.md) |
| **AI and authorship** | [`agent`](packages/agent/README.md) (models and MCP clients edit through suggestions) · [`ai-review`](packages/ai-review/README.md) (accept or reject AI rewrites) · [`react-native-ai-review`](packages/react-native-ai-review/README.md) (the same in React Native) · [`authorship`](packages/authorship/README.md) (who or what wrote each passage) |
| **UI kit** | [`ui-core`](packages/ui-core/README.md) (web components) · [`ui-react`](packages/ui-react/README.md) · [`react-native-ui`](packages/react-native-ui/README.md) · [`react-native-charts`](packages/react-native-charts/README.md) · [`react-native-data-grid`](packages/react-native-data-grid/README.md) · [`react-native-signature`](packages/react-native-signature/README.md) · [`react-native-forms`](packages/react-native-forms/README.md) (forms from JSON) · [`react-native-sortable`](packages/react-native-sortable/README.md) · [`react-native-drafts`](packages/react-native-drafts/README.md) · [`ui-editor`](packages/ui-editor/README.md) · [`ui-sortable`](packages/ui-sortable/README.md) · [`toast`](packages/editora-toast/README.md) · [`workflow`](packages/workflow/README.md) (workflow builder) · [`react-native-workflow`](packages/react-native-workflow/README.md) · [`icons`](packages/icons/README.md) · [`react-icons`](packages/react-icons/README.md) · [`react-native-composer`](packages/react-native-composer/README.md) · [`react-native-document-preview`](packages/react-native-document-preview/README.md) · [`react-native-icons`](packages/react-native-icons/README.md) |
| **Tooling** | [`cli`](packages/cli/README.md) · [`ui-testing`](packages/ui-testing/README.md) · [`codemods`](packages/codemods/README.md) |

## 🚀 Why Editora? Free where other editors charge

The features teams usually end up paying for in an editor are free plugins and packages here, under the MIT license:

| You need | Other editors (December 2026) | Editora |
|---|---|---|
| Comments on the text | TinyMCE Professional plan, CKEditor collaboration add-on, Tiptap paid plans | Free [comments plugin](https://docs.editorakit.dev/docs/plugins/comments) |
| Track changes (suggested edits) | TinyMCE Enterprise or add-on, CKEditor collaboration add-on | Free [track changes plugin](https://docs.editorakit.dev/docs/plugins/track-changes) |
| Word import and export | TinyMCE add-on from $39 a month, Tiptap paid plans | Free [`@editora/docx`](packages/docx/README.md) |
| PDF export | TinyMCE add-on from $29 a month | Free [`@editora/pdf`](packages/pdf/README.md), tagged for accessibility |
| Clean pastes from Word and Google Docs | TinyMCE PowerPaste (Professional plan) | Free [`@editora/paste-cleaner`](packages/paste-cleaner/README.md) |
| No license key or load metering | TinyMCE and CKEditor 5 meter editor loads on paid plans | None |

All 36 TinyMCE premium plugins, with what Editora has and doesn't have: [TinyMCE premium plugins, free alternatives](https://docs.editorakit.dev/docs/compare/tinymce-premium-plugins-free-alternatives). Guides: [Next.js](https://docs.editorakit.dev/docs/tutorials/nextjs-rich-text-editor), [Vue](https://docs.editorakit.dev/docs/tutorials/vue-rich-text-editor), [HTML forms (Laravel, Django, Rails)](https://docs.editorakit.dev/docs/tutorials/html-rich-text-editor), [comments and track changes in React](https://docs.editorakit.dev/docs/tutorials/react-editor-comments-track-changes).

### What the editor has

- **Formatting:** bold, italic, underline, strikethrough, colours, fonts, sizes, line height, alignment, indents, right-to-left text
- **Structure:** headings, lists, checklists, quotes, [tables](packages/plugins/table/README.md) with merging and resizing, footnotes, page breaks
- **Media:** a [media manager](packages/plugins/media-manager/README.md) for images, video, audio and embeds
- **Code and math:** code blocks in 24 languages (load Prism to colour them), an HTML source view with highlighting, LaTeX and MathML formulas
- **Writing faster:** undo and redo, find and replace, Markdown shortcuts, a `/` menu, format painter, [keyboard shortcuts](https://docs.editorakit.dev/docs/guide/keyboard-shortcuts)
- **Review:** [track changes](https://docs.editorakit.dev/docs/plugins/track-changes), [comments](https://docs.editorakit.dev/docs/plugins/comments), [mentions](https://docs.editorakit.dev/docs/plugins/mentions), [version diff](https://docs.editorakit.dev/docs/plugins/version-diff), [approval workflow](https://docs.editorakit.dev/docs/plugins/approval-workflow), [collaboration](https://docs.editorakit.dev/docs/plugins/collaboration) with a sync server you run
- **Checks:** [accessibility](https://docs.editorakit.dev/docs/plugins/a11y-checker), [spelling](https://docs.editorakit.dev/docs/plugins/spell-check) (English built in), content rules, document structure, personal data that follows a pattern, translations
- **Files:** [import Word, export Word and PDF](https://docs.editorakit.dev/docs/plugins/document-manager) in the browser

All 60 plugins, with what each one does and where it stops: [plugin directory](https://docs.editorakit.dev/docs/plugins/plugin-directory).

### What it does not do

- It keeps no document history. Version diff compares two versions that your application stores.
- Approvals, roles and redaction run in the browser. Your server has to enforce who may save, approve or publish.
- Automatic checks find some problems, not all. A clean accessibility report is not WCAG conformance, and a clean scan does not mean a document has no personal data.
- It has no hosted service: you run the collaboration server and store files and comments yourself.
- The project is young and has a small community. See [when to choose something else](https://docs.editorakit.dev/docs/getting-started/alternatives#when-to-choose-something-else).

### For developers

- **Any framework:** a React component, and a web component for Vue, Angular, Svelte and plain HTML
- **TypeScript:** typings ship with every package
- **Server rendering:** the packages can be imported and rendered without a DOM, checked with Next.js
- **Small bundles:** you pay for the plugins you import; see [sizes](packages/plugins/README.md#choose-an-entry-point)
- **Themes:** light, dark and your own, with CSS variables
- **Icons:** 504 in [`@editora/icons`](packages/icons/README.md), [`@editora/react-icons`](packages/react-icons/README.md) and [`@editora/react-native-icons`](packages/react-native-icons/README.md)

## 📸 What it looks like

<div align="center">
  <img src="images/editor-track-changes.png" alt="Track changes: an inserted and a deleted passage in the text, and a card with the author, the time and buttons to accept or reject" width="420">
  <img src="images/editor-version-diff.png" alt="Version diff: the text with removed and added words marked, a formatting change named, and a new paragraph" width="420">
  <br>
  <img src="images/editor-accessibility-checker.png" alt="The accessibility checker panel: a list of problems in the text, with the reason and a fix for the open one" width="420">
  <img src="images/editor-source-view.png" alt="The HTML source view with line numbers and syntax highlighting" width="420">
  <br>
  <img src="packages/plugins/docs/images/math.png" alt="The formula dialog with templates and a preview" width="420">
  <img src="packages/react/docs/images/themes.png" alt="Two editors: one in the dark theme, one in a custom theme" width="420">
</div>

## 🖼️ Media manager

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
- `@editora/plugins/enterprise` for review, checks, structured content and files
- Per-plugin subpaths (for example `@editora/plugins/bold`, `@editora/plugins/spell-check`) for the smallest bundles

All three entry paths (`full`, `lite`, `enterprise`) are completely free and fully customizable.

### The `enterprise` entry (`@editora/plugins/enterprise`)

22 plugins, all free:

- Review and working together: `TrackChangesPlugin`, `CommentsPlugin`, `MentionPlugin`, `VersionDiffPlugin`, `ApprovalWorkflowPlugin`, `CollaborationPlugin`
- Checks on the content: `A11yCheckerPlugin`, `SpellCheckPlugin`, `ContentRulesPlugin`, `DocSchemaPlugin`, `PIIRedactionPlugin`, `TranslationWorkflowPlugin`
- Structured and reusable content: `ConditionalContentPlugin`, `DataBindingPlugin`, `MergeTagPlugin`, `TemplatePlugin`, `BlocksLibraryPlugin`, `CitationsPlugin`
- Files, pasting and speed: `DocumentManagerPlugin`, `MediaManagerPlugin`, `SmartPastePlugin`, `SlashCommandsPlugin`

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

## 💻 Usage

The [quick start](#quick-start) shows the React component. More, with code that is tested: [React](packages/react/README.md), [web component](packages/core/README.md), [plugins](packages/plugins/README.md), [themes](packages/themes/README.md).

### Web component

```html
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@editora/core/dist/webcomponent.min.css" />
<script type="module" src="https://cdn.jsdelivr.net/npm/@editora/core/dist/webcomponent.js"></script>

<editora-editor
  id="editor"
  height="300"
  statusbar="true"
  plugins="heading bold italic underline list link history"
  toolbar="undo redo | heading | bold italic underline | bullist numlist | link"
>
  <p>Start editing your content here...</p>
</editora-editor>

<script type="module">
  const editor = document.getElementById('editor');
  editor.addEventListener('content-change', (event) => console.log(event.detail.html));
  editor.addEventListener('editor-ready', () => console.log(editor.getContent()));
</script>
```

The names `plugins` and `toolbar` take are in the [plugin catalog](packages/plugins/README.md#plugin-catalog).

### Status bar, dark theme and uploads in React

```tsx
import { EditoraEditor } from '@editora/react';
import { BoldPlugin, HistoryPlugin, MediaManagerPlugin, TablePlugin } from '@editora/plugins';

import '@editora/themes/themes/default.css';
import '@editora/themes/themes/dark.css';
import '@editora/plugins/styles.css';

const plugins = [
  HistoryPlugin(),
  BoldPlugin(),
  TablePlugin(),
  MediaManagerPlugin({
    maxFileSize: 5 * 1024 * 1024,
    allowedTypes: ['image/jpeg', 'image/png'],
    uploadHandler: async (file) => {
      const body = new FormData();
      body.append('file', file);
      const response = await fetch('/api/upload', { method: 'POST', body });
      return (await response.json()).url;
    },
  }),
];

export default function Editor() {
  return (
    <div data-theme="dark">
      <EditoraEditor defaultValue="<p>Hello</p>" plugins={plugins} statusbar={{ enabled: true }} />
    </div>
  );
}
```

The status bar shows the cursor position, the word, character and line counts, and the size of the selection.

### A plugin of your own

```tsx
import type { Plugin } from '@editora/core';

export const TodayPlugin = (): Plugin => ({
  name: 'today',
  toolbar: [{ label: 'Insert date', command: 'insertToday', type: 'button', icon: '📅' }],
  commands: {
    insertToday: () => document.execCommand('insertText', false, new Date().toLocaleDateString()),
  },
  keymap: { 'Mod-Alt-Shift-o': 'insertToday' },
});
```

See [custom plugins](https://docs.editorakit.dev/docs/guide/custom-plugins).

## 🏗️ How it is built

The document is the HTML in a `contenteditable` element, and plugins add toolbar buttons, commands and shortcuts to it. You load HTML and save HTML. There is no separate document model or schema; if you need one, for example for custom block types with strict rules, Tiptap, ProseMirror or Lexical suit that better.

```
packages/
├── core/           the editor and the web component, no framework
├── react/          the React component
├── plugins/        60 plugins, also published one by one
├── themes/         stylesheets and CSS variables
├── docx/ pdf/ …    document tools that work with any editor
└── ui-core/ …      the UI kit
```

## 🔒 Security

Typed, pasted and loaded HTML goes through a sanitiser (DOMPurify): scripts, event handlers such as `onerror`, and `javascript:` links are removed. The same functions are exported:

```ts
import { sanitizeHTML } from '@editora/core';

const clean = sanitizeHTML(untrustedHtml);
```

- The browser parses HTML written between the `<editora-editor>` tags before Editora sees it. Put only trusted HTML there and load the rest with `setContent()`.
- Sanitise again on your server. Anybody can send it something the editor never saw.
- Check uploads on your server as well: the media manager's size and type limits run in the browser.

## 🧪 Testing

```bash
npm install
npm run build
npm test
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

The [API reference](https://docs.editorakit.dev/docs/reference/api) is generated from the typings of every package. Start with the props of [`EditoraEditor`](packages/react/README.md#props), the [web component](packages/core/README.md#configure-it) and the [plugin options](packages/plugins/README.md#configure-a-plugin).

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
- **React** - 16.8 to 19 are supported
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

**Editora** - free, MIT-licensed building blocks for writing apps.
