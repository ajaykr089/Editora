# @editora/plugin-underline

[![Version](https://img.shields.io/npm/v/@editora/plugin-underline)](https://www.npmjs.com/package/@editora/plugin-underline)
[![License](https://img.shields.io/npm/l/@editora/plugin-underline)](https://github.com/ajaykr089/Editora/blob/main/LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Size](https://img.shields.io/bundlephobia/minzip/@editora/plugin-underline)](https://bundlephobia.com/package/@editora/plugin-underline)

> [!IMPORTANT]
> **Live Website:** https://docs.editorakit.dev/  
> **Storybook:** https://storybook.editorakit.dev/


Underline formatting plugin for Editora rich text editor.

## Installation

```bash
npm install @editora/plugin-underline
```

Or bundled plugins:

```bash
npm install @editora/plugins
```

## Usage

```ts
import { UnderlinePlugin } from "@editora/plugin-underline";
// or: import { UnderlinePlugin } from "@editora/plugins";

const plugins = [UnderlinePlugin()];
```

## Command and Shortcut

- Command: `toggleUnderline`
- Shortcut: `Mod-u`

## Notes

- Applies/removes underline on the selected text.
