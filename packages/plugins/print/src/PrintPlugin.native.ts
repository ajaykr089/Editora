import type { Plugin } from '@editora/core';
import { commandContent } from '../../shared/editorPlugins';
import { getCleanEditorHTML } from '../../shared/editorOutput';
import { notify } from '../../shared/notify';
import { printHtml } from '../../shared/printFrame';
import { sanitizeHtml } from '../../shared/sanitizeHtml';

/** What printed pages need on top of the shared print styles: the parts other plugins put in a document. */
const PRINT_EXTRAS = `
  body { overflow-wrap: anywhere; }
  .rte-page-break, [data-page-break] { height: 0; margin: 0; border: 0; background: none; }
  .rte-page-break::before, .rte-page-break::after, .rte-anchor, .rte-footnote-backref { display: none; }
  .rte-footnotes { margin-top: 2em; padding-top: 1em; border-top: 1px solid #bbb; font-size: 0.9em; }
  .rte-footnote-ref { vertical-align: super; font-size: 0.75em; }
  .rte-checklist, ul[data-type="checklist"] { list-style: none; padding-left: 0; }
  mark, [style*="background"], td, th { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
`;

/** Formulas are laid out by KaTeX's stylesheet, which the page only has once a formula is on it. */
const formulaStyles = (content: HTMLElement): Element[] =>
  content.querySelector('.katex')
    ? Array.from(document.querySelectorAll('#rte-katex-layout, link[href*="katex"][rel="stylesheet"]'))
    : [];

const printDocument = (_value?: unknown, context?: { editorElement?: unknown; contentElement?: unknown }): boolean => {
  const content = commandContent(context);
  if (!content) return false;
  printHtml(sanitizeHtml(getCleanEditorHTML(content)), {
    title: document.title,
    lang: content.closest('[lang]')?.getAttribute('lang') || undefined,
    dir: getComputedStyle(content).direction,
    css: PRINT_EXTRAS,
    styles: formulaStyles(content),
  }).catch(() => notify('This browser did not open its print dialog.', 'error'));
  return true;
};

export const PrintPlugin = (): Plugin => ({
  name: "print",

  toolbar: [
    {
      label: "Print",
      command: "print",
      icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" focusable="false" aria-hidden="true"><path d="M7 9V4h10v5M6 18h12v-4H6v4Zm0 0v2h12v-2M6 9H5a2 2 0 0 0-2 2v3h3m12-5h1a2 2 0 0 1 2 2v3h-3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      shortcut: "Mod-p",
    },
  ],

  commands: {
    print: printDocument,
  },

  keymap: {
    "Mod-p": "print",
  },
});
