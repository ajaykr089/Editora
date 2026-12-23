# Fullscreen Plugin

[![Version](https://img.shields.io/npm/v/@editora/plugin-fullscreen)](https://www.npmjs.com/package/@editora/plugin-fullscreen)
[![License](https://img.shields.io/npm/l/@editora/plugin-fullscreen)](https://github.com/ajaykr089/Editora/blob/main/LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Size](https://img.shields.io/bundlephobia/minzip/@editora/plugin-fullscreen)](https://bundlephobia.com/package/@editora/plugin-fullscreen)

> [!IMPORTANT]
> **Live Website:** https://docs.editorakit.dev/  
> **Storybook:** https://storybook.editorakit.dev/


Fullscreen for the Editora rich text editor: the editor fills the browser window until the person leaves it again.

## Installation

```bash
npm install @editora/plugins
```

## Usage

```tsx
import { EditoraEditor } from '@editora/react';
import { BoldPlugin, FullscreenPlugin, ItalicPlugin } from '@editora/plugins';

const plugins = [BoldPlugin(), ItalicPlugin(), FullscreenPlugin()];

export default function Editor() {
  return <EditoraEditor plugins={plugins} />;
}
```

With the web component: `<editora-editor plugins="bold italic fullscreen">`.

## Commands and keys

| Command | Keys | What it does |
| --- | --- | --- |
| `toggleFullscreen` | `Mod-Alt-Shift-f` | Fills the window with the editor, or puts it back |
| | `Escape` | Leaves fullscreen. An open dialog or menu closes first |

`Mod` is Cmd on a Mac and Ctrl elsewhere. The toolbar item is `fullscreen`.

## Good to know

- It fills the browser window, not the screen: it does not use the browser's Fullscreen API.
- One editor at a time can be fullscreen.
- The state is not saved: after a reload the editor is back in its place.
