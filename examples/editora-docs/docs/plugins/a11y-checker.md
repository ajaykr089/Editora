---
title: Accessibility Checker Plugin
description: Find accessibility problems in what people write, see where they are, and fix them with one click and one undo.
keywords: [editora, plugins, accessibility, checker, wcag]
---

# Accessibility Checker Plugin

Finds accessibility problems in what people write, shows where they are and offers fixes.

## What it does

- Opens a panel beside the text that lists accessibility problems in the content: missing or useless alt text, link text such as "click here", skipped or fake headings, tables without headers, low contrast, fake lists, unnamed buttons and form fields, and more.
- Shows where each problem is, explains why it matters and names the WCAG criterion.
- Offers fixes. Each fix is one undo step and reaches your `onChange` straight away. Fixes that need words (alt text, link text) ask for them.
- Follows the document: the list updates as people type, undo or paste.
- Writes nothing into the document except the fixes you choose. The frame around a problem is drawn over the text.

The checks come from [`@editora/content-a11y`](../content-tools/content-a11y.md), which lists every rule and can run the same checks on a server, in CI or on the command line.

**What it cannot tell you:** automatic checks find some problems, not all. A clean list does not mean the content conforms to WCAG. Whether alt text describes the picture, or a heading describes its section, needs a person.

## Usage

```ts
import { A11yCheckerPlugin } from "@editora/plugins";

const plugins = [
  A11yCheckerPlugin({
    // The page title is the h1, so headings in the content start at h2.
    minHeadingLevel: 2,
    // Turn rules off, or change how serious they are.
    rules: { "heading-long": "off", "link-url-text": "warning" },
  }),
];
```

## Try it

```tsx live
function A11yCheckerDemo() {
  const plugins = React.useMemo(
    () => [HeadingPlugin(), BoldPlugin(), LinkPlugin(), HistoryPlugin(), A11yCheckerPlugin()],
    [],
  );

  return (
    <EditoraEditor
      plugins={plugins}
      defaultValue={'<h2>Launch plan</h2><p>Open the checker from the toolbar, then <a href="/plan">click here</a>.</p><h4>Dates</h4><p>Friday.</p>'}
    />
  );
}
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

With the web component, set the options in `pluginConfig`:

```js
editor.setConfig({
  plugins: "bold italic link history a11yChecker",
  pluginConfig: { a11yChecker: { minHeadingLevel: 2 } },
});
```
