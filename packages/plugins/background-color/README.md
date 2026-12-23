# @editora/background-color

[![Version](https://img.shields.io/npm/v/@editora/background-color)](https://www.npmjs.com/package/@editora/background-color)
[![License](https://img.shields.io/npm/l/@editora/background-color)](https://github.com/ajaykr089/Editora/blob/main/LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Size](https://img.shields.io/bundlephobia/minzip/@editora/background-color)](https://bundlephobia.com/package/@editora/background-color)

> [!IMPORTANT]
> **Live Website:** https://docs.editorakit.dev/  
> **Storybook:** https://storybook.editorakit.dev/


Background color plugin for Editora rich text editor.

## What It Does

- Applies highlight/background color to selected text.
- Opens a picker with 32 named colors (8 hues in 4 tones), the colors used last, and a field for any hex color.
- "No highlight" takes the highlight off again, also from part of a highlighted run.
- Works with the keyboard: arrow keys move in the grid, Enter picks, Escape closes.
- Handles multi-line selections and editor-scoped insertion.
- Integrates with history transactions for undo/redo.

## Installation

```bash
npm install @editora/background-color
```

Or use bundled plugins package:

```bash
npm install @editora/plugins
```

## Usage

```ts
import { BackgroundColorPlugin } from "@editora/background-color";
// or: import { BackgroundColorPlugin } from "@editora/plugins";

const plugins = [BackgroundColorPlugin()];
```

## Toolbar Command and Shortcut

- Command: `openBackgroundColorPicker`
- Shortcut: `Mod-Shift-h`

## Notes

- Use with `@editora/text-color` for full text styling controls.
