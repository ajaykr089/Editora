# @editora/code-sample

[![Version](https://img.shields.io/npm/v/@editora/code-sample)](https://www.npmjs.com/package/@editora/code-sample)
[![License](https://img.shields.io/npm/l/@editora/code-sample)](https://github.com/ajaykr089/Editora/blob/main/LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Size](https://img.shields.io/bundlephobia/minzip/@editora/code-sample)](https://bundlephobia.com/package/@editora/code-sample)

> [!IMPORTANT]
> **Live Website:** https://docs.editorakit.dev/  
> **Storybook:** https://storybook.editorakit.dev/


Code sample plugin for Editora rich text editor.

## What It Does

- Inserts structured code blocks from a dialog.
- Treats code block content as managed block content.
- Offers 24 languages and marks the block with a `language-…` class.
- Does not colour the code by itself: load Prism.js in your app for that (below).

## Installation

```bash
npm install @editora/code-sample
```

Or bundle install:

```bash
npm install @editora/plugins
```

Optional syntax highlighting:

```bash
npm install prismjs
```

## Usage

```ts
import { CodeSamplePlugin } from "@editora/code-sample";

const plugins = [CodeSamplePlugin()];
```

## Toolbar Command and Shortcut

- Command: `insertCodeBlock`
- Toolbar label: `Insert Code`
- Shortcut: `Mod-Alt-e`

## Prism Integration (Optional)

If Prism is loaded in your app, code blocks can be highlighted using language classes.

```ts
import Prism from "prismjs";
import "prismjs/themes/prism.css";
import "prismjs/components/prism-javascript";

(window as any).Prism = Prism;
```

## Notes

- Public package entry exports `CodeSamplePlugin`.
