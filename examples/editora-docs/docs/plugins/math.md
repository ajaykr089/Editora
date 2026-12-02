---
title: "Math formulas in a rich text editor (LaTeX and MathML)"
sidebar_label: Math Plugin
description: "Write and display mathematical formulas in a web editor: type LaTeX or MathML, see a live preview rendered with KaTeX, insert inline or block equations, and show saved formulas on any page."
keywords:
  [
    display mathematical formula,
    math formula editor,
    latex rich text editor,
    katex editor,
    mathml editor,
    equation editor javascript,
    react math editor,
  ]
---

# Math formulas in a rich text editor

The Math plugin lets people write mathematical formulas in an Editora editor and see them typeset as they type. Formulas are written in LaTeX (or MathML), previewed live, and rendered with [KaTeX](https://katex.org), the fast math typesetting library used across the web. A formula can sit inside a sentence or stand on its own line, and it can be edited again at any time.

## Add math to the editor

```bash
npm i @editora/react @editora/plugins
```

```tsx
import { EditoraEditor } from "@editora/react";
import { MathPlugin, HistoryPlugin } from "@editora/plugins";
// Or only this plugin: import { MathPlugin } from "@editora/plugins/math";

const plugins = [MathPlugin(), HistoryPlugin()];

export function Editor() {
  return <EditoraEditor plugins={plugins} defaultValue="<p>Hello</p>" />;
}
```

KaTeX comes with the package and loads the first time someone opens the formula dialog, so pages that never use math do not download it.

## Try it

Press Ctrl+Shift+M (⌘⇧M on a Mac), or the Insert Math button, then pick a template such as Fraction or Integral and watch the preview.

```tsx live
function MathDemo() {
  const plugins = React.useMemo(
    () => [BoldPlugin(), ItalicPlugin(), MathPlugin(), HistoryPlugin()],
    [],
  );

  return (
    <EditoraEditor
      plugins={plugins}
      defaultValue="<p>Put the caret at the end of this line and insert a formula, for example E = mc^2: </p>"
    />
  );
}
```

## Writing a formula

The formula dialog has:

- **Format**: LaTeX or MathML.
- **Quick templates**: one click inserts a starting point you can change.
- **Inline math**: on, the formula sits inside the sentence; off, it is a block on its own line, centred.
- **Preview**: the typeset formula, updated as you type.

Double-click a formula in the document to open it in the dialog again and change it.

| Action | Windows and Linux | Mac | Toolbar | Command |
| --- | --- | --- | --- | --- |
| Insert or edit a formula | Ctrl+Shift+M | ⌘⇧M | Insert Math | `insertMath` |

## LaTeX quick reference

These are the dialog's templates. Each is ordinary LaTeX, so anything else KaTeX supports works too.

| Formula | LaTeX |
| --- | --- |
| Fraction | `\frac{a}{b}` |
| Square root | `\sqrt{x}` |
| Power | `x^{2}` |
| Subscript | `x_{sub}` |
| Definite integral | `\int_{a}^{b} f(x) \, dx` |
| Summation | `\sum_{i=1}^{n} x_{i}` |
| Limit | `\lim_{x \to 0} f(x)` |
| Derivative | `\frac{d}{dx} f(x)` |
| 2×2 matrix | `\begin{pmatrix} a & b \\ c & d \end{pmatrix}` |
| System of equations | `\begin{cases} x + y = 1 \\ 2x - y = 0 \end{cases}` |

## How formulas are saved

Each formula is saved in the editor's HTML with its source next to the typeset version, so it can always be shown again or edited:

```html
<!-- Inline: inside a sentence -->
<span class="math-formula" data-math-formula="\frac{a}{b}" data-math-format="latex">…typeset formula…</span>

<!-- Block: on its own line -->
<div class="math-block" data-math-formula="\sum_{i=1}^{n} x_{i}" data-math-format="latex">…typeset formula…</div>
```

## Display saved formulas on a page

To show the saved HTML outside the editor (a blog post, a report, an answer page), typeset each formula from its source with KaTeX:

```bash
npm i katex
```

```ts
import katex from "katex";
import "katex/dist/katex.min.css";

/** Typesets every saved formula inside `root` (for example, the element you put the saved HTML into). */
export function renderFormulas(root: ParentNode = document) {
  root.querySelectorAll<HTMLElement>("[data-math-formula]").forEach((el) => {
    if (el.dataset.mathFormat !== "latex") return; // MathML formulas display natively
    katex.render(el.dataset.mathFormula ?? "", el, {
      displayMode: el.classList.contains("math-block"),
      throwOnError: false,
    });
  });
}
```

Formulas written in MathML need no library: current versions of Chrome, Edge, Firefox and Safari display MathML on their own.

## Offline and locked-down pages

KaTeX's layout styles come with the package, so formulas are laid out correctly with no network. Only KaTeX's fonts are taken from a CDN, and only for looks: if they are blocked, formulas use the page's serif font. If KaTeX cannot load at all, the dialog still opens and the formula is kept as text (`$E = mc^2$`), with its source saved.

## Related

- [Plugins](../packages/plugins): the full plugin catalogue and presets.
- [Special characters](./special-characters): single symbols such as ±, ∞ and Greek letters, without a formula.
