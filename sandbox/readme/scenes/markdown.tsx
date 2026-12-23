import { MarkdownEditor } from '@editora/markdown-editor';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import '@editora/themes/themes/default.css';
import '@editora/themes/themes/dark.css';
import '@editora/plugins/styles.css';
import '@editora/light-code-editor/dist/light-code-editor.css';

const tour = `---
title: Writing in Editora
tags: [editor, markdown]
---

# Writing in Editora

Write **markdown** on the left and watch it render on the right, with nothing rewritten as you type[^1].

## What you get

- [x] A toolbar, shortcuts and a status bar
- [x] Front matter, footnotes, tables and math
- [ ] Your next idea

> Select a word and press **Cmd/Ctrl + B** to make it bold.

\`\`\`js
const greeting = 'Hello from Editora';
console.log(greeting);
\`\`\`

[^1]: The markdown is the document.
`;
const rich = `# Writing in Editora

Edit **rich text** if you prefer, and the markdown is written for you.

## What you get

- [x] A toolbar, shortcuts and a status bar
- [x] Tables, links, images and code
- [ ] Your next idea

> Select a word and press **Cmd/Ctrl + B** to make it bold.

\`\`\`js
const greeting = 'Hello from Editora';
\`\`\`
`;
const math = `---
title: Release notes
author: Ajay Kumar
tags: [markdown, preview]
draft: false
---

# Everything the preview understands

Euler's identity, $e^{i\\pi} + 1 = 0$, sits inline, and a display formula gets its own line:

$$
\\int_{-\\infty}^{\\infty} e^{-x^2} \\, dx = \\sqrt{\\pi}
$$

Footnotes link to their note and back[^1], and task lists keep their checkboxes:

- [x] Front matter, collapsed above the title
- [x] Footnotes, tables and math
- [ ] Anything you add next

[^1]: A note at the end of the page, with a link back to where it was used.
`;
const spanish = `# Escribe en Editora

Escribe **markdown** a la izquierda y míralo a la derecha. Cada texto de la interfaz se puede traducir.

- [x] Barra de herramientas y atajos
- [x] Vista dividida con desplazamiento sincronizado
- [ ] Tu próxima idea

> Selecciona una palabra y pulsa **Cmd/Ctrl + B**.
`;
const labels = { source: 'Fuente', richText: 'Texto enriquecido', edit: 'Editar', split: 'Dividido', preview: 'Vista previa', previewHeading: 'Vista previa' };
const renderMath = (tex: string, displayMode: boolean) => katex.renderToString(tex, { displayMode, output: 'html', throwOnError: false });

const variants = {
  light: { width: 1040, node: <MarkdownEditor defaultValue={tour} height={580} renderMath={renderMath} /> },
  rich: { width: 1040, node: <MarkdownEditor defaultValue={rich} height={546} editorType="rich" /> },
  preview: { width: 760, node: <MarkdownEditor defaultValue={math} mode="preview" renderMath={renderMath} /> },
  translated: { width: 1040, node: <MarkdownEditor defaultValue={spanish} height={380} labels={labels} /> },
};

export default function Scene({ params }: { params: URLSearchParams }) {
  const { width, node } = variants[(params.get('variant') ?? 'light') as keyof typeof variants];
  const dark = params.get('theme') === 'dark';
  return <div className="scene" data-theme={dark ? 'dark' : undefined} style={{ width, padding: 24, boxSizing: 'border-box', background: dark ? '#0f1520' : '#eef2f8' }}>{node}</div>;
}
