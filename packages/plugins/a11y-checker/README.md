# @editora/a11y-checker

[![Version](https://img.shields.io/npm/v/@editora/a11y-checker)](https://www.npmjs.com/package/@editora/a11y-checker)
[![License](https://img.shields.io/npm/l/@editora/a11y-checker)](https://github.com/ajaykr089/Editora/blob/main/LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Size](https://img.shields.io/bundlephobia/minzip/@editora/a11y-checker)](https://bundlephobia.com/package/@editora/a11y-checker)

> [!IMPORTANT]
> **Live Website:** https://docs.editorakit.dev/  
> **Storybook:** https://storybook.editorakit.dev/


Accessibility checker plugin for Editora rich text editor.

## What it does

- Opens a panel beside the text that lists accessibility problems in the content: missing or useless alt text, link text such as "click here", skipped or fake headings, tables without headers, low contrast, fake lists, unnamed buttons and form fields, and more.
- Shows where each problem is, explains why it matters and names the WCAG criterion.
- Offers fixes. Each fix is one undo step and reaches your `onChange` straight away. Fixes that need words (alt text, link text) ask for them.
- Follows the document: the list updates as people type, undo or paste.
- Writes nothing into the document except the fixes you choose. The frame around a problem is drawn over the text.

The checks come from [`@editora/content-a11y`](https://www.npmjs.com/package/@editora/content-a11y), which lists every rule and can run the same checks on a server, in CI or on the command line.

**What it cannot tell you:** automatic checks find some problems, not all. A clean list does not mean the content conforms to WCAG. Whether alt text describes the picture, or a heading describes its section, needs a person.

## Installation

```bash
npm install @editora/a11y-checker
```

It is also part of `@editora/plugins`.

## Usage

```ts
import { A11yCheckerPlugin } from "@editora/a11y-checker";

const plugins = [
  A11yCheckerPlugin({
    // The page title is the h1, so headings in the content start at h2.
    minHeadingLevel: 2,
    // Turn rules off, or change how serious they are.
    rules: { "heading-long": "off", "link-url-text": "warning" },
  }),
];
```

## Options

All optional.

| Option | What it does |
| --- | --- |
| `rules` | Turn a rule `'off'`, or make it an `'error'`, `'warning'` or `'info'` |
| `minHeadingLevel` | The highest heading level content may use |
| `maxAltLength` | Alt text longer than this is reported (150 characters) |
| `background` | The page background, for contrast (`#ffffff`) |
| `genericLinkText` | More link texts to treat as meaningless, for example in your language |
| `fileTypes` | File extensions a link should announce |
| `messages` | Your own wording for a rule's message, by rule id |

## Command

- Command: `toggleA11yChecker`
- Toolbar label: `Accessibility`
- Shortcut: `Mod-Shift-Alt-a`
- Escape, or the close button, closes the panel and goes back to the text.
