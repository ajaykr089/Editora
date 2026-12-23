# @editora/code

[![Version](https://img.shields.io/npm/v/@editora/code)](https://www.npmjs.com/package/@editora/code)
[![License](https://img.shields.io/npm/l/@editora/code)](https://github.com/ajaykr089/Editora/blob/main/LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Size](https://img.shields.io/bundlephobia/minzip/@editora/code)](https://bundlephobia.com/package/@editora/code)

> [!IMPORTANT]
> **Live Website:** https://docs.editorakit.dev/  
> **Storybook:** https://storybook.editorakit.dev/


Source view plugin for Editora rich text editor.

## What It Does

- Toggles source-editor mode for HTML editing.
- Shows the HTML in [`@editora/light-code-editor`](https://www.npmjs.com/package/@editora/light-code-editor), with syntax highlighting, line numbers, search, folding and matching brackets.
- Allows direct source modifications and write-back to editor content.

## Installation

```bash
npm install @editora/code
```

Or bundled plugins:

```bash
npm install @editora/plugins
```

## Usage

```ts
import { CodePlugin } from "@editora/code";
// or: import { CodePlugin } from "@editora/plugins";

const plugins = [CodePlugin()];
```

## Command and Shortcut

- Command: `toggleSourceView`
- Shortcut: `Mod-Shift-S`

## Notes

- **Save** puts the edited HTML in the document as one undo step, cleaned like any other content. **Cancel** leaves the document as it was.
