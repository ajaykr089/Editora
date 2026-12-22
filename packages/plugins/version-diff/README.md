# @editora/version-diff

[![Version](https://img.shields.io/npm/v/@editora/version-diff)](https://www.npmjs.com/package/@editora/version-diff)
[![License](https://img.shields.io/npm/l/@editora/version-diff)](https://github.com/ajaykr089/Editora/blob/main/LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Size](https://img.shields.io/bundlephobia/minzip/@editora/version-diff)](https://bundlephobia.com/package/@editora/version-diff)

> [!IMPORTANT]
> **Live Website:** https://docs.editorakit.dev/  
> **Storybook:** https://storybook.editorakit.dev/

Shows what changed in a document since an earlier version of it.

- Compares the text, the formatting, links, headings, lists, tables, pictures (their file, size and alternative text),
  alignment and other attributes, and says what changed in words: "Heading 2 changed to heading 3", "Link changed from … to …".
- Shows the changes in one text or side by side, with buttons to step through them and a view of only what changed.
- When two versions look the same but their HTML is not, it says so instead of reporting "no differences".
- Builds what it shows as text, so an earlier version loaded from a server cannot bring a script with it.

It compares two versions. It does not keep a history: your application stores the versions and passes one in. A paragraph
that was moved is shown as removed in one place and added in the other.

## Installation

```bash
npm install @editora/version-diff
```

It is also part of `@editora/plugins`.

## Usage

```ts
import { VersionDiffPlugin } from '@editora/version-diff';

const plugins = [
  VersionDiffPlugin({
    async getBaselineHtml({ editorRoot }) {
      const response = await fetch(`/api/documents/${editorRoot.id}/published`);
      if (!response.ok) throw new Error('Could not load the published version');
      return response.text();
    },
  }),
];
```

If `getBaselineHtml` fails, the dialog says that the version could not be loaded and offers to try again.

With the web component:

```js
editor.setConfig({
  plugins: 'bold history versionDiff',
  toolbar: { items: 'bold undo redo | versionDiff' },
  pluginConfig: { versionDiff: { baselineHtml: '<p>The approved text</p>' } },
});
```

## Which version it compares with

The first of these that there is:

1. the `baselineHtml` passed to the `openVersionDiff` command,
2. what `getBaselineHtml` returns,
3. a version set while the page is open (`setVersionDiffBaseline`, or "Use current as earlier version" in the dialog),
4. the `baselineHtml` option,
5. the text the editor started with.

## Options

| Option | Type | Default | What it does |
| --- | --- | --- | --- |
| `baselineHtml` | `string` | none | The version to compare with. |
| `getBaselineHtml` | `({ editor, editorRoot }) => string \| Promise<string>` | none | Loads that version when the dialog opens. |
| `mode` | `'word' \| 'line'` | `'word'` | Mark the words that changed, or show a changed paragraph as removed and added whole. |
| `ignoreWhitespace` | `boolean` | `true` | Leave out differences in spacing and empty paragraphs. |
| `maxTokens` | `number` | `1200` | Paragraphs with more words than this are only compared around the words they share. |
| `maxMatrixSize` | `number` | `1000000` | How much work one comparison may take. When a part is too long, the dialog says that it is shown as replaced whole. |
| `labels` | `object` | English | The texts of the dialog's controls. |

## Commands

| Command | Value | Shortcut |
| --- | --- | --- |
| `openVersionDiff` | optional `{ baselineHtml, mode, ignoreWhitespace }` | `Ctrl/Cmd+Alt+Shift+H` or `F8` |
| `setVersionDiffBaseline` | `{ html }`, or nothing for the current text | |

In the dialog, the arrow keys switch between the two views and `Escape` closes it.

## License

MIT
