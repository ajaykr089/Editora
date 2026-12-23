# @editora/text-color

[![Version](https://img.shields.io/npm/v/@editora/text-color)](https://www.npmjs.com/package/@editora/text-color)
[![License](https://img.shields.io/npm/l/@editora/text-color)](https://github.com/ajaykr089/Editora/blob/main/LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Size](https://img.shields.io/bundlephobia/minzip/@editora/text-color)](https://bundlephobia.com/package/@editora/text-color)

> [!IMPORTANT]
> **Live Website:** https://docs.editorakit.dev/  
> **Storybook:** https://storybook.editorakit.dev/


Text color plugin for Editora rich text editor.

## What It Does

- Applies foreground text color to current selection.
- Opens a picker with 32 named colors (8 hues in 4 tones), the colors used last, and a field for any hex color.
- "Automatic" takes the color off again, also from part of a colored run.
- Works with the keyboard: arrow keys move in the grid, Enter picks, Escape closes.
- Preserves editor selection handling for multi-instance use.
- Integrates with history transactions.

## Installation

```bash
npm install @editora/text-color
```

Or use bundled plugins package:

```bash
npm install @editora/plugins
```

## Usage

```ts
import { TextColorPlugin } from "@editora/text-color";
// or: import { TextColorPlugin } from "@editora/plugins";

const plugins = [TextColorPlugin()];
```

## Toolbar Command

- Command: `openTextColorPicker`

## Notes

- For highlight/background styling, combine with `@editora/background-color`.
