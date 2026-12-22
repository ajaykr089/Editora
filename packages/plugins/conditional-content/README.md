# @editora/conditional-content

[![Version](https://img.shields.io/npm/v/@editora/conditional-content)](https://www.npmjs.com/package/@editora/conditional-content)
[![License](https://img.shields.io/npm/l/@editora/conditional-content)](https://github.com/ajaykr089/Editora/blob/main/LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Size](https://img.shields.io/bundlephobia/minzip/@editora/conditional-content)](https://bundlephobia.com/package/@editora/conditional-content)

> [!IMPORTANT]
> **Live Website:** https://docs.editorakit.dev/  
> **Storybook:** https://storybook.editorakit.dev/


`@editora/conditional-content` adds template-style conditional blocks (`IF/ELSE`) to Editora, with audience/locale targeting and preview evaluation.

## Features

- Native framework-agnostic plugin (no framework dependency)
- Works in React (Vite/CRA) and Web Component without changes
- Insert/edit conditional blocks with:
  - condition expression
  - audience targeting
  - locale targeting
  - optional `ELSE` branch
- Grouped toolbar controls for conditional rule + preview
- Inline floating block actions (Edit / Delete) when caret is inside a conditional block
- Preview mode to evaluate visible branch from runtime context
- Multi-instance safe (per-editor preview/context state)
- Accessible dialog (`role="dialog"`, focus trap, `Esc` close)
- Dark/light theme support

## Install

```bash
npm install @editora/conditional-content
```

## Basic Usage (React)

```tsx
import { EditoraEditor } from '@editora/react';
import { ConditionalContentPlugin, BoldPlugin, HistoryPlugin } from '@editora/plugins';

const plugins = [
  BoldPlugin(),
  HistoryPlugin(),
  ConditionalContentPlugin({
    defaultCondition: 'user.role == "admin"',
    enableElseByDefault: true,
  }),
];

export default function App() {
  return <EditoraEditor plugins={plugins} />;
}
```

## Basic Usage (Web Component)

```html
<editora-editor id="editor"></editora-editor>
<script>
  const editor = document.getElementById('editor');
  editor.setConfig({
    plugins: 'bold history conditionalContent',
    toolbar: {
      items: 'bold undo redo | conditionalContent conditionalPreview',
    },
    pluginConfig: {
      conditionalContent: {
        defaultCondition: 'user.role == "admin"',
        enableElseByDefault: true,
      },
    },
  });
</script>
```

Accepted aliases: `conditionalContent`, `conditional-content`, `conditionalcontent`.

## Toolbar Commands

- `openConditionalDialog` → open insert/edit dialog
- `insertConditionalBlock` → insert block directly with config
- `editConditionalBlock` → edit currently selected conditional block
- `toggleConditionalPreview` → preview on/off
- `deleteConditionalBlock` → remove the currently selected conditional block
- `setConditionalContext` → update runtime context for preview evaluation

## Keyboard Shortcuts

- `Ctrl/Cmd + Alt + Shift + N` or `F9` → open conditional dialog
- `F10` → toggle preview
- `Esc` → close conditional dialog

## Condition Syntax (default evaluator)

Supported examples:

- `user.role == "admin"`
- `locale == "en-US"`
- `user.tier != "free"`
- `order.total >= 100`
- `user.tags contains "beta"`
- `user.role in ["admin", "editor"]`
- `feature.newDashboard` (truthy)
- `!feature.newDashboard` (falsy)

Join conditions with `&&` and `||`, turn one around with `!`, and group them with brackets: `user.role == "admin" && (order.total >= 100 || user.vip)`. A condition with a mistake in it is reported in the dialog.

You can override evaluator with `evaluateCondition`.

## Publishing: choose the branch for a reader

The saved document holds every branch. Choose the right one on your server before you send the page: hiding a branch with CSS would still send it to the reader.

```ts
import { resolveConditionalContent } from '@editora/plugins/enterprise';

const html = resolveConditionalContent(savedHtml, {
  context: { user: { role: 'admin' } },
  audience: 'internal',
  locale: 'en-US',
  // On a server: document: new JSDOM('').window.document
});
```

A preview is never saved: the document keeps all its branches while one is shown.

## Advanced Usage

### Runtime context from API/state

```ts
ConditionalContentPlugin({
  async getContext({ editorRoot }) {
    const docId = editorRoot.getAttribute('data-doc-id');
    const res = await fetch(`/api/docs/${docId}/context`);
    if (!res.ok) return {};
    return res.json();
  },
  currentAudience: 'internal',
  currentLocale: 'en-US',
});
```

### Custom evaluator

```ts
ConditionalContentPlugin({
  evaluateCondition(condition, context) {
    // Plug your own parser/evaluator here
    if (!condition) return true;
    return condition === 'always' || Boolean(context['featureEnabled']);
  },
});
```

### Set/refresh context at runtime

```ts
(window as any).executeEditorCommand?.('setConditionalContext', {
  user: { role: 'editor' },
  audience: 'internal',
  locale: 'en-US',
});

(window as any).executeEditorCommand?.('toggleConditionalPreview', true);
```

## Edge Cases Covered

- Preview/edit state is isolated per editor instance.
- Dialog focus is trapped; `Esc` always closes.
- Preview mode locks conditional bodies to prevent accidental edits.
- `IF/ELSE` body visibility updates after context changes.
- Insertion preserves current selection content into the `IF` branch.
