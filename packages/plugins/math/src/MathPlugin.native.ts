import { escapeHtml } from '../../shared/escapeHtml';
import { whilePageLives } from '../../shared/whilePageLives';
import { createUiDialog } from '../../shared/uiDialog';
import type { Plugin } from '@editora/core';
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
  const ui = createUiDialog({
    source: editorContent,
    title: initialData ? 'Edit Formula' : 'Insert Formula',
    name: 'math-dialog',
    closeClass: 'close-btn',
    width: 600,
    onClosed: () => {
      if (previewRaf !== null) cancelAnimationFrame(previewRaf);
      previewRaf = null;
    },
  });
  const { overlay, dialog } = ui;

  let currentFormat: 'latex' | 'mathml' = initialData?.format || 'latex';
  let currentFormula = initialData?.formula || '';
  // What was typed in each format: switching format shows that format's own formula, not the other's text.
  const formulaByFormat: Record<'latex' | 'mathml', string> = { latex: '', mathml: '' };
  formulaByFormat[currentFormat] = currentFormula;
  const currentInline = initialData?.inline !== false;
  let previewRaf: number | null = null;
  let lastPreviewSignature = '';

  ui.body.innerHTML = `
    <div class="rte-ui-row" role="radiogroup" aria-label="Format" style="gap: 16px;">
      <label class="rte-ui-check"><input type="radio" name="format" value="latex" ${currentFormat === 'latex' ? 'checked' : ''}> LaTeX</label>
      <label class="rte-ui-check"><input type="radio" name="format" value="mathml" ${currentFormat === 'mathml' ? 'checked' : ''}> MathML</label>
    </div>
    <div class="rte-ui-field">
      <span id="math-templates-label">Templates</span>
      <div id="templates-grid" role="group" aria-labelledby="math-templates-label" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: 6px;"></div>
    </div>
    <div class="rte-ui-field">
      <label for="formula-input">Formula</label>
      <textarea id="formula-input" class="rte-ui-input" rows="3" spellcheck="false" autocapitalize="off" style="font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;">${escapeHtml(currentFormula)}</textarea>
    </div>
    <div class="rte-ui-field">
      <span id="math-preview-label">Preview</span>
      <div id="preview-area" class="rte-ui-card pad" role="status" aria-labelledby="math-preview-label" style="min-height: 64px; display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px; overflow-x: auto; font-weight: 400;"></div>
    </div>
    <label class="rte-ui-check"><input type="checkbox" id="inline-cb" ${currentInline ? 'checked' : ''}> Keep in the line of text</label>`;
  ui.footer.innerHTML = `
    <button type="button" class="rte-ui-button cancel-btn">Cancel</button>
    <button type="button" class="rte-ui-button primary" id="insert-btn" disabled>${initialData ? 'Update' : 'Insert'}</button>`;
  ui.open();
  // The dialog opens centred, then keeps its top edge where it is. Its height changes as it is used (MathML has
  // fewer templates than LaTeX, a formula makes the preview taller), and a centred dialog moved everything in it:
  // after a click on MathML the LaTeX option was no longer under the pointer.
  requestAnimationFrame(() => {
    // On a phone the dialog is a sheet at the bottom of the screen.
    if (!overlay.isConnected || window.matchMedia?.('(max-width: 560px)').matches) return;
    const top = Math.max(0, dialog.getBoundingClientRect().top - overlay.getBoundingClientRect().top);
    overlay.style.alignItems = 'flex-start';
    overlay.style.paddingTop = `${top}px`;
  });

  const formulaInput = dialog.querySelector('#formula-input') as HTMLTextAreaElement;
  const previewArea = dialog.querySelector('#preview-area') as HTMLDivElement;
  const templatesGrid = dialog.querySelector('#templates-grid') as HTMLDivElement;
  const formatRadios = dialog.querySelectorAll('input[name="format"]') as NodeListOf<HTMLInputElement>;
  const inlineCb = dialog.querySelector('#inline-cb') as HTMLInputElement;
  const insertBtn = dialog.querySelector('#insert-btn') as HTMLButtonElement;
  const setInsertEnabled = (enabled: boolean) => {
    insertBtn.disabled = !enabled;
  };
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
      <button type="button" class="rte-ui-button" data-formula="${encodeFormulaAttr(t.formula)}" title="${t.description}">${t.name}</button>
    `).join('');
  };

  const updatePreview = () => {
    const formula = formulaInput.value.trim();
    const signature = `${currentFormat}:${formula}`;
    if (signature === lastPreviewSignature) return;
    lastPreviewSignature = signature;
    
    if (!formula) {
      previewArea.innerHTML = '<span class="rte-ui-help">The formula appears here.</span>';
      setInsertEnabled(false);
      return;
    }

    // MathML typed (or left over) in LaTeX mode was rendered as a LaTeX string of tag names, and LaTeX in
    // MathML mode as plain text; either could be inserted as such.
    const otherFormat = looksLikeOtherFormat(formula, currentFormat);
    if (otherFormat) {
      setInsertEnabled(false);
      const otherName = otherFormat === 'mathml' ? 'MathML' : 'LaTeX';
      previewArea.innerHTML = `<span>This looks like ${otherName}.</span><button type="button" class="rte-ui-button" data-switch-format="${otherFormat}">Switch to ${otherName}</button>`;
      return;
    }

    setInsertEnabled(true);

    try {
      if (currentFormat === 'latex') {
        const katex = getKatex();
        previewArea.innerHTML = katex
          ? katex.renderToString(formula, { displayMode: false, throwOnError: false })
          : `<code>${escapeHtml(formula)}</code>`;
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
      previewArea.innerHTML = '<span class="rte-ui-error-text">This formula cannot be read.</span>';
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

  const closeDialog = ui.close;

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

  cancelBtn.addEventListener('click', closeDialog);
  insertBtn.addEventListener('click', insertMath);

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
    setTimeout(whilePageLives(initDoubleClick), 100);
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
