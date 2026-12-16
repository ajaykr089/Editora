import { escapeHtml } from '../../shared/escapeHtml';
import { initDialogOverlay } from '../../shared/dialogHelpers';
import type { Plugin } from '@editora/core';
import { mountOverlay } from '../../shared/overlayHost';
import { createStyleElement } from '../../shared/injectedStyles';
import { activeSelection } from '../../shared/shadowSelection';

/**
 * MathPlugin - Native implementation for mathematical equations
 * 
 * Features:
 * - Math dialog with LaTeX/MathML templates
 * - Live KaTeX preview
 * - Double-click to edit formulas
 * - Inline/block math support
 */

const MATH_TEMPLATES = {
  latex: [
    { name: 'Fraction', formula: '\\frac{a}{b}', description: 'Simple fraction' },
    { name: 'Square Root', formula: '\\sqrt{x}', description: 'Square root' },
    { name: 'Power', formula: 'x^{2}', description: 'Exponent/power' },
    { name: 'Subscript', formula: 'x_{sub}', description: 'Subscript' },
    { name: 'Integral', formula: '\\int_{a}^{b} f(x) \\, dx', description: 'Definite integral' },
    { name: 'Summation', formula: '\\sum_{i=1}^{n} x_{i}', description: 'Summation' },
    { name: 'Limit', formula: '\\lim_{x \\to 0} f(x)', description: 'Limit' },
    { name: 'Derivative', formula: '\\frac{d}{dx} f(x)', description: 'Derivative' },
    { name: 'Matrix 2x2', formula: '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}', description: '2x2 matrix' },
    { name: 'System', formula: '\\begin{cases} x + y = 1 \\\\ 2x - y = 0 \\end{cases}', description: 'System of equations' },
  ],
  mathml: [
    { name: 'Fraction', formula: '<mfrac><mi>a</mi><mi>b</mi></mfrac>', description: 'Simple fraction' },
    { name: 'Square Root', formula: '<msqrt><mi>x</mi></msqrt>', description: 'Square root' },
    { name: 'Power', formula: '<msup><mi>x</mi><mn>2</mn></msup>', description: 'Exponent/power' },
    { name: 'Subscript', formula: '<msub><mi>x</mi><mi>sub</mi></msub>', description: 'Subscript' },
    { name: 'Parentheses', formula: '<mrow><mo>(</mo><mi>a</mi><mo>+</mo><mi>b</mi><mo>)</mo></mrow>', description: 'Grouped expression' },
  ],
};

let savedSelection: Range | null = null;
let editingMathElement: HTMLElement | null = null;
/** KaTeX, once it has loaded (a host page may also provide its own as `window.katex`). */
let katexInstance: any = null;
let katexLoading: Promise<any> | null = null;
const KATEX_FALLBACK_VERSION = '0.16.9';
let activeMathEditorContent: HTMLElement | null = null;
let selectedMathElement: HTMLElement | null = null;
const DARK_THEME_SELECTOR = '[data-theme="dark"], .dark, .editora-theme-dark';

// Global flag to ensure listener is added only once across all instances
const MATHML_ELEMENTS = new Set([
  'math', 'mrow', 'mi', 'mn', 'mo', 'ms', 'mtext', 'mspace', 'msup', 'msub', 'msubsup', 'mfrac', 'msqrt',
  'mroot', 'mfenced', 'mstyle', 'mpadded', 'mphantom', 'menclose', 'mtable', 'mtr', 'mtd', 'mlabeledtr',
  'munder', 'mover', 'munderover', 'mmultiscripts', 'mprescripts', 'none', 'semantics', 'annotation',
]);

const MATHML_ATTRIBUTES = new Set([
  'display', 'displaystyle', 'mathvariant', 'mathsize', 'mathcolor', 'mathbackground', 'scriptlevel',
  'fence', 'separator', 'stretchy', 'symmetric', 'lspace', 'rspace', 'largeop', 'movablelimits',
  'accent', 'accentunder', 'open', 'close', 'separators', 'linethickness', 'columnalign', 'rowalign',
  'columnspacing', 'rowspacing', 'columnlines', 'rowlines', 'frame', 'notation', 'width', 'height',
  'depth', 'voffset', 'minsize', 'maxsize', 'form', 'encoding', 'xmlns', 'dir', 'class', 'id',
]);

/**
 * Reduce user-entered or document-stored MathML to a whitelist of MathML elements and
 * attributes before it is assigned to innerHTML. The formula in the dialog's preview (and in
 * Edit mode) can come from the document, and a bare `<img onerror>` or `<script>` inside
 * "MathML" would otherwise run. Parsing happens in an inert DOMParser document so nothing
 * executes while it is being inspected.
 */
/**
 * `<mfenced>` is not part of MathML Core: Chrome and Edge draw its contents without the fences, so `(a+b)` showed as
 * `a+b`. It is written out as the `<mrow>` with `<mo>` fences and separators it stands for, which every browser draws.
 */
const expandMfenced = (doc: Document, fenced: Element): void => {
  const ns = fenced.namespaceURI || 'http://www.w3.org/1998/Math/MathML';
  const operator = (text: string): Element => {
    const mo = doc.createElementNS(ns, 'mo');
    mo.textContent = text;
    return mo;
  };
  const open = fenced.getAttribute('open') ?? '(';
  const close = fenced.getAttribute('close') ?? ')';
  const items = Array.from(fenced.children);
  // By the definition a comma goes between every two items, but this plugin's own template used to write
  // <mfenced><mi>a</mi><mo>+</mo><mi>b</mi></mfenced> for (a+b): items that bring their own operators get none.
  const defaultSeparators = items.some((item) => item.localName === 'mo') ? '' : ',';
  const separators = Array.from((fenced.getAttribute('separators') ?? defaultSeparators).replace(/\s+/g, ''));
  const row = doc.createElementNS(ns, 'mrow');
  if (open) row.appendChild(operator(open));
  // With several items they are grouped in an inner row, as the MathML 3 definition of <mfenced> does.
  const inner = items.length > 1 ? doc.createElementNS(ns, 'mrow') : row;
  items.forEach((item, index) => {
    if (index > 0 && separators.length) inner.appendChild(operator(separators[Math.min(index - 1, separators.length - 1)]));
    inner.appendChild(item);
  });
  if (inner !== row) row.appendChild(inner);
  if (close) row.appendChild(operator(close));
  fenced.replaceWith(row);
};

const sanitizeMathMl = (markup: string): string => {
  const doc = new DOMParser().parseFromString(`<body>${markup}</body>`, 'text/html');
  // Innermost first, so a fence inside a fence is expanded before the one around it moves it.
  Array.from(doc.body.querySelectorAll('mfenced')).reverse().forEach((fenced) => expandMfenced(doc, fenced));

  const clean = (node: Node): void => {
    Array.from(node.childNodes).forEach((child) => {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const element = child as Element;
        if (!MATHML_ELEMENTS.has(element.localName.toLowerCase())) {
          // Drop the element entirely, including anything nested inside it.
          element.remove();
          return;
        }
        Array.from(element.attributes).forEach((attr) => {
          if (!MATHML_ATTRIBUTES.has(attr.name.toLowerCase())) element.removeAttribute(attr.name);
        });
        clean(element);
      } else if (child.nodeType !== Node.TEXT_NODE) {
        child.parentNode?.removeChild(child);
      }
    });
  };
  clean(doc.body);

  return doc.body.innerHTML;
};

declare global {
  interface Window {
    __mathPluginDoubleClickInitialized?: boolean;
    __mathPluginObjectSelectionInitialized?: boolean;
  }
}

/**
 * The format a formula is plainly written in when it is not the selected one: MathML markup (it starts with a
 * MathML tag) in LaTeX mode, or LaTeX (a command and no markup at all) in MathML mode. Null when it may well be
 * the selected format.
 */
const looksLikeOtherFormat = (formula: string, format: 'latex' | 'mathml'): 'latex' | 'mathml' | null => {
  const text = formula.trim();
  if (format === 'latex') {
    const tag = /^<\s*([a-z][a-z0-9]*)/i.exec(text);
    return tag && MATHML_ELEMENTS.has(tag[1].toLowerCase()) ? 'mathml' : null;
  }
  return !text.includes('<') && /\\[a-zA-Z]+|[\^_]\{/.test(text) ? 'latex' : null;
};

const getKatex = (): any => (window as any).katex ?? katexInstance;

export interface MathPluginOptions {
  /**
   * Where KaTeX's font files come from: the URL of a folder holding them (KaTeX's `dist/fonts`, served by you), or
   * `false` to load none. With none the formulas are laid out correctly in the page's own serif font. By default
   * they come from jsDelivr, for the installed KaTeX version, and only when a formula is shown.
   */
  fonts?: string | false;
}

let fontsOption: string | false | undefined;

/** The base URL of the font files, or null for none. A URL that cannot sit in url("...") is refused. */
const resolveFontsBase = (version: string): string | null => {
  if (fontsOption === false) return null;
  const base =
    typeof fontsOption === 'string' && fontsOption.trim()
      ? fontsOption.trim()
      : `https://cdn.jsdelivr.net/npm/katex@${version}/dist/fonts`;
  if (/["'\\()\s]/.test(base)) return null;
  return base.replace(/\/+$/, '');
};

/**
 * KaTeX's stylesheet. Without it a formula shows twice (KaTeX writes an accessible MathML copy next to the visual
 * one and hides it with CSS) and fractions and superscripts lose their layout. The rules come with the package and
 * go into the page as a <style> (with the page's CSP nonce), so they work with no network. Only its font files are
 * fetched, from the `fonts` option's folder, and only when a formula uses them; a page's own KaTeX stylesheet wins.
 * The whole stylesheet used to be linked from a CDN, which a strict style-src blocked and which every page that
 * loaded the plugin requested.
 */
const ensureKatexStyles = (css: string | null, version: string): void => {
  if (!css) return;
  const pageHasKatexStylesheet = Boolean(document.querySelector('link[href*="katex"][rel="stylesheet"]'));
  const base = pageHasKatexStylesheet ? null : resolveFontsBase(version);
  const text = base
    ? css.replace(/url\(fonts\/([A-Za-z0-9_.-]+)\)/g, (_match, file: string) => `url("${base}/${file}")`)
    : css.replace(/@font-face\s*\{[^}]*\}/g, '');
  let style = document.getElementById('rte-katex-layout') as HTMLStyleElement | null;
  if (!style) {
    style = createStyleElement();
    style.id = 'rte-katex-layout';
    document.head.appendChild(style);
  }
  if (style.textContent !== text) style.textContent = text;
};

let katexCss: string | null = null;

/**
 * Loads KaTeX from the npm package, on first use. It never rejects: if KaTeX cannot be loaded the dialog still
 * opens (the preview then shows the formula as typed), and a later attempt tries again. The dialog used to wait for a
 * script injected from a CDN, so on an offline or locked-down page it never opened at all.
 */
const loadKaTeX = (): Promise<any> => {
  const ready = getKatex();
  if (ready) {
    ensureKatexStyles(katexCss, ready.version ?? KATEX_FALLBACK_VERSION);
    return Promise.resolve(ready);
  }

  if (!katexLoading) {
    katexLoading = (async () => {
      try {
        const loaded: any = await import('katex');
        katexInstance = loaded.default ?? loaded;
      } catch {
        katexInstance = null;
      }
      try {
        katexCss = (await import('katex/dist/katex.min.css?raw')).default;
      } catch {
        katexCss = null;
      }
      ensureKatexStyles(katexCss, katexInstance?.version ?? KATEX_FALLBACK_VERSION);
      if (!katexInstance) katexLoading = null;
      return katexInstance;
    })();
  }
  return katexLoading;
};

const getEditorContentFromSelection = (): HTMLElement | null => {
  const selection = activeSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const node = selection.getRangeAt(0).startContainer;
  const element = node.nodeType === Node.ELEMENT_NODE
    ? (node as HTMLElement)
    : node.parentElement;
  return (element?.closest('.rte-content, .editora-content') as HTMLElement | null) || null;
};

const getElementForNode = (node: Node | null): HTMLElement | null => {
  if (!node) return null;
  return node.nodeType === Node.ELEMENT_NODE ? node as HTMLElement : node.parentElement;
};

const getEditorContentForNode = (node: Node | null): HTMLElement | null => {
  const element = getElementForNode(node);
  return (element?.closest('.rte-content, .editora-content, [contenteditable="true"]') as HTMLElement | null) || null;
};

const recordDomHistoryTransaction = (editor: HTMLElement, beforeHTML: string, afterHTML: string): void => {
  if (beforeHTML === afterHTML) return;
  if (typeof (window as any).execEditorCommand === 'function') {
    (window as any).execEditorCommand('recordDomTransaction', editor, beforeHTML, afterHTML);
    return;
  }

  if (typeof (window as any).executeEditorCommand !== 'function') return;

  try {
    (window as any).executeEditorCommand('recordDomTransaction', { editor, beforeHTML, afterHTML });
  } catch {
    // History plugin may be unavailable.
  }
};

const getMathElementFromTarget = (target: EventTarget | null): HTMLElement | null => {
  if (!(target instanceof Element)) return null;
  const mathElement = target.closest('.math-formula, .math-block');
  return mathElement instanceof HTMLElement ? mathElement : null;
};

const clearSelectedMathElement = (): void => {
  if (!selectedMathElement) return;
  selectedMathElement.classList.remove('math-object-selected');
  selectedMathElement.removeAttribute('data-rte-selected-object');
  selectedMathElement = null;
};

const selectMathElement = (mathElement: HTMLElement): void => {
  if (selectedMathElement === mathElement) return;

  clearSelectedMathElement();
  selectedMathElement = mathElement;
  mathElement.classList.add('math-object-selected');
  mathElement.setAttribute('data-rte-selected-object', 'true');

  const selection = activeSelection();
  if (!selection) return;

  const range = document.createRange();
  range.selectNode(mathElement);
  selection.removeAllRanges();
  selection.addRange(range);
};

const placeCaretAfterMathDeletion = (editorContent: HTMLElement, referenceNode: ChildNode | null): void => {
  const selection = activeSelection();
  if (!selection) return;

  const range = document.createRange();
  if (referenceNode && referenceNode.parentNode === editorContent) {
    range.setStartBefore(referenceNode);
  } else {
    range.selectNodeContents(editorContent);
    range.collapse(false);
  }

  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
};

const ensureMathEditorHasBlock = (editorContent: HTMLElement): void => {
  if (editorContent.childNodes.length > 0) return;
  const paragraph = document.createElement('p');
  paragraph.appendChild(document.createElement('br'));
  editorContent.appendChild(paragraph);
};

const deleteSelectedMathElement = (): boolean => {
  if (!selectedMathElement || !selectedMathElement.isConnected) {
    clearSelectedMathElement();
    return false;
  }

  const mathElement = selectedMathElement;
  const editorContent = getEditorContentForNode(mathElement);
  if (!editorContent) {
    clearSelectedMathElement();
    return false;
  }

  const beforeHTML = editorContent.innerHTML;
  const nextSibling = mathElement.nextSibling;
  mathElement.remove();
  ensureMathEditorHasBlock(editorContent);
  clearSelectedMathElement();
  placeCaretAfterMathDeletion(editorContent, nextSibling);

  const afterHTML = editorContent.innerHTML;
  recordDomHistoryTransaction(editorContent, beforeHTML, afterHTML);
  editorContent.dispatchEvent(new window.Event('input', { bubbles: true }));
  return beforeHTML !== afterHTML;
};

const injectMathObjectSelectionStyles = (): void => {
  if (document.getElementById('math-object-selection-styles')) return;

  const style = createStyleElement();
  style.id = 'math-object-selection-styles';
  style.textContent = `
    .math-object-selected {
      outline: 2px solid #2563eb !important;
      outline-offset: 2px;
      box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.18);
    }
  `;
  document.head.appendChild(style);
};

const initializeMathObjectSelection = (): void => {
  if (typeof window === 'undefined' || window.__mathPluginObjectSelectionInitialized) return;
  window.__mathPluginObjectSelectionInitialized = true;
  injectMathObjectSelectionStyles();

  document.addEventListener('pointerdown', (event) => {
    const mathElement = getMathElementFromTarget(event.target);
    if (!mathElement) {
      const target = event.target as Element | null;
      if (!target?.closest?.('.math-dialog-overlay')) {
        clearSelectedMathElement();
      }
      return;
    }

    event.preventDefault();
    getEditorContentForNode(mathElement)?.focus();
    selectMathElement(mathElement);
  }, true);

  document.addEventListener('keydown', (event) => {
    if (!selectedMathElement) return;

    if (event.key === 'Escape') {
      clearSelectedMathElement();
      return;
    }

    if (event.key !== 'Backspace' && event.key !== 'Delete') return;

    event.preventDefault();
    event.stopPropagation();
    deleteSelectedMathElement();
  }, true);
};

const isDarkThemeContext = (editorContent?: HTMLElement | null): boolean => {
  const source = editorContent || getEditorContentFromSelection();
  if (source?.closest(DARK_THEME_SELECTOR)) return true;

  const selection = activeSelection();
  if (selection && selection.rangeCount > 0) {
    const node = selection.getRangeAt(0).startContainer;
    const element = node.nodeType === Node.ELEMENT_NODE
      ? (node as HTMLElement)
      : node.parentElement;
    if (element?.closest(DARK_THEME_SELECTOR)) return true;
  }

  const active = document.activeElement as HTMLElement | null;
  if (active?.closest(DARK_THEME_SELECTOR)) return true;

  return document.body.matches(DARK_THEME_SELECTOR) || document.documentElement.matches(DARK_THEME_SELECTOR);
};

const showMathDialog = async (
  initialData?: { formula: string; format: 'latex' | 'mathml'; inline: boolean },
  preferredEditorContent?: HTMLElement | null,
) => {
  document.querySelectorAll('.math-dialog-overlay').forEach((el) => el.remove());

  const editorContent =
    preferredEditorContent ||
    (editingMathElement?.closest('.rte-content, .editora-content') as HTMLElement | null) ||
    getEditorContentFromSelection() ||
    activeMathEditorContent;
  activeMathEditorContent = editorContent || null;

  const selection = activeSelection();
  if (selection && selection.rangeCount > 0) {
    const range = selection.getRangeAt(0);
    savedSelection = editorContent && editorContent.contains(range.commonAncestorContainer)
      ? range.cloneRange()
      : null;
  }

  await loadKaTeX();
  const isDarkTheme = isDarkThemeContext(editorContent);
  const palette = isDarkTheme
    ? {
      overlay: 'rgba(0, 0, 0, 0.62)',
      dialogBg: 'var(--editora-page-menu, #1f2937)',
      border: 'var(--editora-page-border, #3b4657)',
      panelBg: 'var(--editora-page-menu, #222d3a)',
      fieldBg: 'var(--editora-page-content, #111827)',
      fieldBorder: 'var(--editora-page-field-border, #4b5563)',
      text: 'var(--editora-page-text, #e2e8f0)',
      muted: 'var(--editora-page-text-muted, #94a3b8)',
      templateBtnBg: 'var(--editora-page-button-hover, #273244)',
      templateBtnHover: 'var(--editora-page-button, #334155)',
      templateBtnText: '#dbe7f7',
      templateSubText: 'var(--editora-page-text-muted, #9fb0c6)',
      previewBg: 'var(--editora-page-content, #111827)',
      previewText: 'var(--editora-page-text, #cbd5e1)',
      cancelBg: 'var(--editora-page-button, #334155)',
      cancelText: 'var(--editora-page-text, #e2e8f0)',
      cancelBorder: 'var(--editora-page-field-border, #4b5563)',
      insertBg: '#3b82f6',
      insertHover: '#2563eb',
      invalid: '#f87171',
    }
    : {
      overlay: 'rgba(0, 0, 0, 0.5)',
      dialogBg: '#ffffff',
      border: '#e1e5e9',
      panelBg: '#f8f9fa',
      fieldBg: '#ffffff',
      fieldBorder: '#ced4da',
      text: '#1f2937',
      muted: '#5c636a',
      templateBtnBg: '#ffffff',
      templateBtnHover: '#f8f9fa',
      templateBtnText: '#1f2937',
      templateSubText: '#5c636a',
      previewBg: '#f8f9fa',
      previewText: '#5c636a',
      cancelBg: '#ffffff',
      cancelText: '#1f2937',
      cancelBorder: '#ced4da',
      insertBg: '#007bff',
      insertHover: '#0069d9',
      invalid: '#cc0000',
    };

  const overlay = document.createElement('div');
  initDialogOverlay(overlay);
  overlay.className = 'math-dialog-overlay';
  overlay.style.cssText = `position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: ${palette.overlay}; display: flex; align-items: center; justify-content: center; z-index: 99999;`;

  const dialog = document.createElement('div');
  dialog.style.cssText = `background: ${palette.dialogBg}; border: 1px solid ${palette.border}; border-radius: 8px; width: 90%; max-width: 600px; max-height: 90vh; overflow: hidden; display: flex; flex-direction: column; box-shadow: 0 10px 25px rgba(0, 0, 0, 0.2); color: ${palette.text};`;

  let currentFormat: 'latex' | 'mathml' = initialData?.format || 'latex';
  let currentFormula = initialData?.formula || '';
  // What was typed in each format: switching format shows that format's own formula, not the other's text.
  const formulaByFormat: Record<'latex' | 'mathml', string> = { latex: '', mathml: '' };
  formulaByFormat[currentFormat] = currentFormula;
  const currentInline = initialData?.inline !== false;
  let previewRaf: number | null = null;
  let lastPreviewSignature = '';

  dialog.innerHTML = `
    <div style="display: flex; justify-content: space-between; align-items: center; padding: 16px 20px; border-bottom: 1px solid ${palette.border}; background: ${palette.panelBg};">
      <h2 style="margin: 0; font-size: 18px; font-weight: 600; color: ${palette.text};">${initialData ? 'Edit' : 'Insert'} Math Formula</h2>
      <button type="button" class="close-btn" style="background: none; border: none; font-size: 28px; cursor: pointer; color: ${palette.muted}; padding: 0; width: 30px; height: 30px; line-height: 1;">×</button>
    </div>
    
    <div style="padding: 20px; overflow-y: auto; flex: 1;">
      <div style="margin-bottom: 20px;">
        <span id="math-format-label" style="display: block; font-weight: 600; margin-bottom: 8px; font-size: 14px; color: ${palette.text};">Format:</span>
        <div role="radiogroup" aria-labelledby="math-format-label" style="display: flex; gap: 16px;">
          <label style="cursor: pointer; color: ${palette.text};"><input type="radio" name="format" value="latex" ${currentFormat === 'latex' ? 'checked' : ''} style="margin-right: 6px;"> LaTeX</label>
          <label style="cursor: pointer; color: ${palette.text};"><input type="radio" name="format" value="mathml" ${currentFormat === 'mathml' ? 'checked' : ''} style="margin-right: 6px;"> MathML</label>
        </div>
      </div>

      <div style="margin-bottom: 20px;">
        <span id="math-templates-label" style="display: block; font-weight: 600; margin-bottom: 8px; font-size: 14px; color: ${palette.text};">Quick Templates:</span>
        <div id="templates-grid" role="group" aria-labelledby="math-templates-label" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px;"></div>
      </div>

      <div style="margin-bottom: 20px;">
        <label style="cursor: pointer; color: ${palette.text};"><input type="checkbox" id="inline-cb" ${currentInline ? 'checked' : ''} style="margin-right: 8px;"> Inline math</label>
      </div>

      <div style="margin-bottom: 20px;">
        <label for="formula-input" style="display: block; font-weight: 600; margin-bottom: 8px; font-size: 14px; color: ${palette.text};">Formula:</label>
        <textarea id="formula-input" rows="4" style="width: 100%; min-height: 112px; padding: 10px 12px; border: 1px solid ${palette.fieldBorder}; border-radius: 6px; font-family: 'Courier New', monospace; font-size: 14px; line-height: 1.45; background: ${palette.fieldBg}; color: ${palette.text}; box-sizing: border-box; overflow-x: hidden; overflow-y: auto; resize: vertical;">${escapeHtml(currentFormula)}</textarea>
      </div>

      <div style="margin-bottom: 20px;">
        <span id="math-preview-label" style="display: block; font-weight: 600; margin-bottom: 8px; font-size: 14px; color: ${palette.text};">Preview:</span>
        <div id="preview-area" role="status" aria-labelledby="math-preview-label" style="min-height: 60px; padding: 15px; border: 1px solid ${palette.fieldBorder}; border-radius: 4px; background: ${palette.previewBg}; display: flex; align-items: center; justify-content: center; color: ${palette.previewText};"></div>
      </div>
    </div>

    <div style="display: flex; justify-content: flex-end; gap: 10px; padding: 16px 20px; border-top: 1px solid ${palette.border}; background: ${palette.panelBg};">
      <button type="button" class="cancel-btn" style="padding: 10px 20px; background: ${palette.cancelBg}; color: ${palette.cancelText}; border: 1px solid ${palette.cancelBorder}; border-radius: 4px; cursor: pointer; font-size: 14px;">Cancel</button>
      <button type="button" id="insert-btn" style="padding: 10px 20px; background: ${palette.insertBg}; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 14px;" disabled>${initialData ? 'Update' : 'Insert'}</button>
    </div>
  `;

  overlay.appendChild(dialog);
  mountOverlay(overlay);
  // The dialog opens centred, then keeps its top edge where it is. Its height changes as it is used (MathML has
  // fewer templates than LaTeX, a formula makes the preview taller), and a centred dialog moved everything in it:
  // after a click on MathML the LaTeX option was no longer under the pointer.
  requestAnimationFrame(() => {
    if (!overlay.isConnected) return;
    const top = Math.max(0, dialog.getBoundingClientRect().top - overlay.getBoundingClientRect().top);
    overlay.style.alignItems = 'flex-start';
    overlay.style.paddingTop = `${top}px`;
    dialog.style.maxHeight = `calc(100% - ${top}px - 16px)`;
  });

  const formulaInput = dialog.querySelector('#formula-input') as HTMLTextAreaElement;
  const previewArea = dialog.querySelector('#preview-area') as HTMLDivElement;
  const templatesGrid = dialog.querySelector('#templates-grid') as HTMLDivElement;
  const formatRadios = dialog.querySelectorAll('input[name="format"]') as NodeListOf<HTMLInputElement>;
  const inlineCb = dialog.querySelector('#inline-cb') as HTMLInputElement;
  const insertBtn = dialog.querySelector('#insert-btn') as HTMLButtonElement;
  // A disabled Insert looked exactly like an enabled one.
  const setInsertEnabled = (enabled: boolean) => {
    insertBtn.disabled = !enabled;
    insertBtn.style.opacity = enabled ? '' : '0.5';
    insertBtn.style.cursor = enabled ? 'pointer' : 'not-allowed';
  };
  const closeBtn = dialog.querySelector('.close-btn') as HTMLButtonElement;
  const cancelBtn = dialog.querySelector('.cancel-btn') as HTMLButtonElement;

  const encodeFormulaAttr = (formula: string): string => encodeURIComponent(formula);
  const decodeFormulaAttr = (encoded: string): string => {
    try {
      return decodeURIComponent(encoded);
    } catch {
      return encoded;
    }
  };

  const updateTemplates = () => {
    const templates = MATH_TEMPLATES[currentFormat];
    templatesGrid.innerHTML = templates.map(t => `
      <button type="button" data-formula="${encodeFormulaAttr(t.formula)}" title="${t.description}" style="padding: 8px; border: 1px solid ${palette.fieldBorder}; border-radius: 4px; background: ${palette.templateBtnBg}; cursor: pointer; text-align: left; transition: background-color 0.16s ease;">
        <div style="font-weight: 600; font-size: 12px; color: ${palette.templateBtnText};">${t.name}</div>
        <div style="font-size: 10px; color: ${palette.templateSubText}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHtml(t.formula.length > 20 ? `${t.formula.substring(0, 20)}…` : t.formula)}</div>
      </button>
    `).join('');
  };

  const updatePreview = () => {
    const formula = formulaInput.value.trim();
    const signature = `${currentFormat}:${formula}`;
    if (signature === lastPreviewSignature) return;
    lastPreviewSignature = signature;
    
    if (!formula) {
      previewArea.innerHTML = `<span style="color: ${palette.previewText};">Enter a formula to see preview</span>`;
      setInsertEnabled(false);
      return;
    }

    // MathML typed (or left over) in LaTeX mode was rendered as a LaTeX string of tag names, and LaTeX in
    // MathML mode as plain text; either could be inserted as such.
    const otherFormat = looksLikeOtherFormat(formula, currentFormat);
    if (otherFormat) {
      setInsertEnabled(false);
      const otherName = otherFormat === 'mathml' ? 'MathML' : 'LaTeX';
      previewArea.innerHTML = `<span style="color: ${palette.previewText};">This looks like ${otherName}.</span><button type="button" data-switch-format="${otherFormat}" style="margin-left: 8px; padding: 4px 10px; border: 1px solid ${palette.fieldBorder}; border-radius: 4px; background: ${palette.templateBtnBg}; color: ${palette.templateBtnText}; cursor: pointer; font-size: 13px;">Switch to ${otherName}</button>`;
      return;
    }

    setInsertEnabled(true);

    try {
      if (currentFormat === 'latex') {
        const katex = getKatex();
        previewArea.innerHTML = katex
          ? katex.renderToString(formula, { displayMode: false, throwOnError: false })
          : `<code style="font-family: 'Courier New', monospace; color: ${palette.previewText};">${escapeHtml(formula)}</code>`;
      } else {
        // For MathML, check if it starts with <math>, if not, wrap it
        if (formula.trim().startsWith('<math')) {
          previewArea.innerHTML = sanitizeMathMl(formula);
        } else {
          // Wrap in <math> tag and render
          previewArea.innerHTML = sanitizeMathMl(`<math xmlns="http://www.w3.org/1998/Math/MathML" display="inline">${formula}</math>`);
        }
      }
    } catch {
      previewArea.innerHTML = `<span style="color: ${palette.invalid};">Invalid formula</span>`;
    }
  };

  const schedulePreview = () => {
    if (previewRaf !== null) {
      cancelAnimationFrame(previewRaf);
    }
    previewRaf = requestAnimationFrame(() => {
      previewRaf = null;
      updatePreview();
    });
  };

  const handleEscape = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    closeDialog();
  };

  const closeDialog = () => {
    document.removeEventListener('keydown', handleEscape, true);
    if (previewRaf !== null) {
      cancelAnimationFrame(previewRaf);
      previewRaf = null;
    }
    if (overlay.parentNode) {
      overlay.parentNode.removeChild(overlay);
    }
  };
  closeBtn.onmouseover = () => {
    closeBtn.style.color = '#f8fafc';
    closeBtn.style.background = isDarkTheme ? 'var(--editora-page-button, #334155)' : '#e5e7eb';
    closeBtn.style.borderRadius = '4px';
  };
  closeBtn.onmouseout = () => {
    closeBtn.style.color = palette.muted;
    closeBtn.style.background = 'none';
  };
  cancelBtn.onmouseover = () => {
    cancelBtn.style.background = isDarkTheme ? 'var(--editora-page-button, #475569)' : '#f3f4f6';
  };
  cancelBtn.onmouseout = () => {
    cancelBtn.style.background = palette.cancelBg;
  };
  insertBtn.onmouseover = () => {
    if (!insertBtn.disabled) insertBtn.style.background = palette.insertHover;
  };
  insertBtn.onmouseout = () => {
    insertBtn.style.background = palette.insertBg;
  };

  templatesGrid.addEventListener('mouseover', (event) => {
    const target = event.target as HTMLElement;
    const button = target.closest('button[data-formula]') as HTMLButtonElement | null;
    if (!button) return;
    button.style.background = palette.templateBtnHover;
  });

  templatesGrid.addEventListener('mouseout', (event) => {
    const target = event.target as HTMLElement;
    const button = target.closest('button[data-formula]') as HTMLButtonElement | null;
    if (!button) return;
    button.style.background = palette.templateBtnBg;
  });

  templatesGrid.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    const button = target.closest('button[data-formula]') as HTMLButtonElement | null;
    if (!button) return;
    formulaInput.value = decodeFormulaAttr(button.getAttribute('data-formula') || '');
    currentFormula = formulaInput.value;
    formulaByFormat[currentFormat] = currentFormula;
    schedulePreview();
  });

  const insertMath = () => {
    const formula = formulaInput.value.trim();
    if (!formula || looksLikeOtherFormat(formula, currentFormat)) return;

    const mathData = { formula, format: currentFormat, inline: inlineCb.checked };
    const mathEl = mathData.inline ? document.createElement('span') : document.createElement('div');
    
    mathEl.className = mathData.inline ? 'math-formula' : 'math-block';
    mathEl.setAttribute('data-math-formula', formula);
    mathEl.setAttribute('data-math-format', currentFormat);
    mathEl.contentEditable = 'false';
    mathEl.style.cssText = mathData.inline 
      ? 'background: #f0f8ff; border: 1px solid #b8daff; border-radius: 4px; padding: 2px 6px; margin: 0 2px; color: #004085; display: inline-block; cursor: pointer;'
      : 'background: #f8f9fa; border: 1px solid #dee2e6; border-radius: 4px; padding: 12px; margin: 8px 0; text-align: center; display: block; cursor: pointer;';
    
    // Render with KaTeX for LaTeX formulas
    if (currentFormat === 'latex') {
      const katex = getKatex();
      try {
        if (!katex) throw new Error('KaTeX is not available');
        mathEl.innerHTML = katex.renderToString(formula, { 
          displayMode: !mathData.inline, 
          throwOnError: false 
        });
      } catch {
        mathEl.textContent = mathData.inline ? `$${formula}$` : `$$${formula}$$`;
      }
    } else {
      // For MathML, wrap in <math> tag if not already wrapped
      if (formula.trim().startsWith('<math')) {
        mathEl.innerHTML = sanitizeMathMl(formula);
      } else {
        // Create proper MathML with namespace
        const mathContent = `<math xmlns="http://www.w3.org/1998/Math/MathML" display="${mathData.inline ? 'inline' : 'block'}">${formula}</math>`;
        mathEl.innerHTML = sanitizeMathMl(mathContent);
      }
    }

    if (editingMathElement) {
      editingMathElement.replaceWith(mathEl);
    } else if (savedSelection) {
      savedSelection.deleteContents();
      savedSelection.insertNode(mathEl);
    } else if (activeMathEditorContent && activeMathEditorContent.isConnected) {
      const fallbackRange = document.createRange();
      fallbackRange.selectNodeContents(activeMathEditorContent);
      fallbackRange.collapse(false);
      fallbackRange.insertNode(mathEl);
    }

    const targetEditor = (mathEl.closest('.rte-content, .editora-content') as HTMLElement | null) || activeMathEditorContent;
    targetEditor?.dispatchEvent(new Event('input', { bubbles: true }));

    closeDialog();
    // Typing goes on after the formula. The caret used to land at the start of the editor, so the next word went
    // there.
    const placed = mathEl.isConnected ? mathEl : null;
    if (placed && targetEditor) {
      targetEditor.focus({ preventScroll: true });
      const after = document.createRange();
      after.setStartAfter(placed);
      after.collapse(true);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(after);
    }
  };

  closeBtn.addEventListener('click', closeDialog);
  cancelBtn.addEventListener('click', closeDialog);
  insertBtn.addEventListener('click', insertMath);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) closeDialog(); });
  document.addEventListener('keydown', handleEscape, true);

  const setFormat = (format: 'latex' | 'mathml', keepFormula: boolean) => {
    if (format === currentFormat) return;
    formulaByFormat[currentFormat] = formulaInput.value;
    currentFormat = format;
    formatRadios.forEach((radio) => {
      radio.checked = radio.value === format;
    });
    // Switching to the format a formula was recognised as keeps it; a plain switch shows that format's own.
    if (keepFormula) formulaByFormat[format] = formulaInput.value;
    formulaInput.value = formulaByFormat[format];
    currentFormula = formulaInput.value;
    lastPreviewSignature = '';
    updateTemplates();
    schedulePreview();
  };

  formatRadios.forEach(radio => {
    radio.addEventListener('change', (e) => {
      setFormat((e.target as HTMLInputElement).value as 'latex' | 'mathml', false);
    });
  });

  previewArea.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest('button[data-switch-format]') as HTMLButtonElement | null;
    if (!button) return;
    setFormat(button.getAttribute('data-switch-format') as 'latex' | 'mathml', true);
    formulaInput.focus();
  });

  formulaInput.addEventListener('input', () => {
    currentFormula = formulaInput.value;
    formulaByFormat[currentFormat] = currentFormula;
    schedulePreview();
  });

  formulaInput.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      insertMath();
    }
  });

  setInsertEnabled(false);
  updateTemplates();
  schedulePreview();
  formulaInput.focus();
};

// Initialize double-click editing (only once globally)
if (typeof window !== 'undefined' && !window.__mathPluginDoubleClickInitialized) {
  window.__mathPluginDoubleClickInitialized = true;
  
  const handleMathDoubleClick = (e: MouseEvent) => {
    const target = e.target as HTMLElement;
    const mathEl = target.closest('.math-formula, .math-block') as HTMLElement;
    
    if (mathEl) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      
      clearSelectedMathElement();
      editingMathElement = mathEl;
      const formula = mathEl.getAttribute('data-math-formula') || '';
      const format = (mathEl.getAttribute('data-math-format') || 'latex') as 'latex' | 'mathml';
      const inline = mathEl.classList.contains('math-formula');
      showMathDialog({ formula, format, inline });
    }
  };

  const initDoubleClick = () => {
    document.addEventListener('dblclick', handleMathDoubleClick, { capture: true });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initDoubleClick);
  } else {
    setTimeout(initDoubleClick, 100);
  }
}

export const MathPlugin = (options: MathPluginOptions = {}): Plugin => {
  fontsOption = options?.fonts;
  return {
    name: "math",
    init: initializeMathObjectSelection,

    toolbar: [
      {
        label: "Insert Math",
        command: "insertMath",
        icon: '<svg width="24" height="24" viewBox="0 0 24 24" focusable="false"><path fill-rule="evenodd" clip-rule="evenodd" d="M9 4.8c.1-.5.5-.8 1-.8h10a1 1 0 1 1 0 2h-9.2L8.3 19.2a1 1 0 0 1-1.7.4l-3.4-4.2a1 1 0 0 1 1.6-1.2l2 2.5L9 4.8Zm9.7 5.5c.4.4.4 1 0 1.4L17 13.5l1.8 1.8a1 1 0 0 1-1.4 1.4L15.5 15l-1.8 1.8a1 1 0 0 1-1.4-1.4l1.8-1.8-1.8-1.8a1 1 0 0 1 1.4-1.4l1.8 1.8 1.8-1.8a1 1 0 0 1 1.4 0Z"></path></svg>',
      },
    ],

    commands: {
      insertMath: (_args: unknown, context: any) => {
        const editorContent =
          context?.contentElement instanceof HTMLElement
            ? context.contentElement
            : null;
        showMathDialog(undefined, editorContent);
        return true;
      },
    },

    keymap: {
      "Mod-Shift-m": "insertMath",
    },
  };
};
