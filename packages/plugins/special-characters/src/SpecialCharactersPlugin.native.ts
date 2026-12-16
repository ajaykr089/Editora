import { initDialogOverlay } from '../../shared/dialogHelpers';
import type { Plugin } from '@editora/core';
import { mountOverlay } from '../../shared/overlayHost';
import { createStyleElement } from '../../shared/injectedStyles';
import { activeSelection } from '../../shared/shadowSelection';

/**
 * SpecialCharactersPlugin - Native implementation
 * 
 * Features:
 * - Dialog with 8 categorized tabs (All, Currency, Text, Quotation, Mathematical, Extended Latin, Symbols, Arrows)
 * - Search/filter characters by name or symbol
 * - Grid display with hover effects
 * - Click to insert at cursor
 * - Responsive design
 * - Complete character sets with descriptions
 */

type CharacterCategory =
  | "all"
  | "currency"
  | "text"
  | "quotation"
  | "mathematical"
  | "extended-latin"
  | "symbols"
  | "arrows";

const characterSets: Record<
  CharacterCategory,
  { name: string; characters: string[] }
> = {
  all: {
    name: "All",
    characters: [
      "€", "£", "¥", "¢", "₹", "₽", "₩", "₿", "₺", "₴", "₦", "₨", "₪", "₫", "₭", "₮", "₯", "₰", "₱", "₲", "₳", "₴", "₵", "₶", "₷", "₹", "₺", "₼", "₽", "₾", "₿",
      '"', "'", "«", "»", "„", "‟", "‹", "›", "‚", "‛", "〝", "〞", "〟", "‟", "„",
      "©", "®", "™", "°", "§", "¶", "†", "‡", "•", "‣", "⁃", "‰", "‱", "′", "″", "‴", "‵", "‶", "‷", "※", "‼", "‽", "‾", "‿", "⁀", "⁁", "⁂", "⁃", "⁇", "⁈", "⁉", "—", "–", "…", "·",
      "+", "-", "×", "÷", "=", "≠", "≈", "≡", "≤", "≥", "<", ">", "±", "∓", "∴", "∵", "∶", "∷", "∸", "∹", "∺", "∻", "∼", "∽", "∾", "∿", "≀", "≁", "≂", "≃", "≄", "≅", "≆", "≇", "≈", "≉", "≊", "≋", "≌", "≍", "≎", "≏", "≐", "≑", "≒", "≓", "≔", "≕", "≖", "≗", "≘", "≙", "≚", "≛", "≜", "≝", "≞", "≟", "≠", "≡", "≢", "≣", "≤", "≥", "≦", "≧", "≨", "≩", "≪", "≫", "≬", "≭", "≮", "≯", "≰", "≱", "≲", "≳", "≴", "≵", "≶", "≷", "≸", "≹", "≺", "≻", "≼", "≽", "≾", "≿", "∞", "√", "¼", "½", "¾", "¹", "²", "³", "µ", "¬",
      "À", "Á", "Â", "Ã", "Ä", "Å", "Æ", "Ç", "È", "É", "Ê", "Ë", "Ì", "Í", "Î", "Ï", "Ð", "Ñ", "Ò", "Ó", "Ô", "Õ", "Ö", "×", "Ø", "Ù", "Ú", "Û", "Ü", "Ý", "Þ", "ß", "à", "á", "â", "ã", "ä", "å", "æ", "ç", "è", "é", "ê", "ë", "ì", "í", "î", "ï", "ð", "ñ", "ò", "ó", "ô", "õ", "ö", "÷", "ø", "ù", "ú", "û", "ü", "ý", "þ", "ÿ",
      "¡", "¿", "‽", "‼", "⁇", "⁈", "⁉", "※", "‾", "‿", "⁀", "⁁", "⁂", "⁃",
      "←", "↑", "→", "↓", "↔", "↕", "↖", "↗", "↘", "↙", "↚", "↛", "↜", "↝", "↞", "↟", "↠", "↡", "↢", "↣", "↤", "↥", "↦", "↧", "↨", "↩", "↪", "↫", "↬", "↭", "↮", "↯", "↰", "↱", "↲", "↳", "↴", "↵", "↶", "↷", "↸", "↹", "↺", "↻", "↼", "↽", "↾", "↿", "⇀", "⇁", "⇂", "⇃", "⇄", "⇅", "⇆", "⇇", "⇈", "⇉", "⇊", "⇋", "⇌", "⇍", "⇎", "⇏", "⇐", "⇑", "⇒", "⇓", "⇔", "⇕", "⇖", "⇗", "⇘", "⇙", "⇚", "⇛", "⇜", "⇝", "⇞", "⇟", "⇠", "⇡", "⇢", "⇣", "⇤", "⇥", "⇦", "⇧", "⇨", "⇩", "⇪", "⇫", "⇬", "⇭", "⇮", "⇯", "⇰", "⇱", "⇲", "⇳", "⇴", "⇵", "⇶", "⇷", "⇸", "⇹", "⇺", "⇻", "⇼", "⇽", "⇾", "⇿",
    ],
  },
  currency: {
    name: "Currency",
    characters: ["€", "£", "¥", "¢", "₹", "₽", "₩", "₿", "₺", "₴", "₦", "₨", "₪", "₫", "₭", "₮", "₯", "₰", "₱", "₲", "₳", "₵", "₶", "₷", "₼", "₾", "₿"],
  },
  text: {
    name: "Text",
    characters: ["©", "®", "™", "°", "§", "¶", "†", "‡", "•", "‣", "⁃", "‰", "‱", "′", "″", "‴", "‵", "‶", "‷", "※", "‼", "‽", "‾", "‿", "⁀", "⁁", "⁂", "—", "–", "…", "·"],
  },
  quotation: {
    name: "Quotation",
    characters: ['"', "'", "«", "»", "„", "‟", "‹", "›", "‚", "‛", "〝", "〞", "〟"],
  },
  mathematical: {
    name: "Mathematical",
    characters: ["+", "-", "×", "÷", "=", "≠", "≈", "≡", "≤", "≥", "<", ">", "±", "∓", "∴", "∵", "∶", "∷", "∸", "∹", "∺", "∻", "∼", "∽", "∾", "∿", "≀", "≁", "≂", "≃", "≄", "≅", "≆", "≇", "≉", "≊", "≋", "≌", "≍", "≎", "≏", "≐", "≑", "≒", "≓", "≔", "≕", "≖", "≗", "≘", "≙", "≚", "≛", "≜", "≝", "≞", "≟", "≢", "≣", "≦", "≧", "≨", "≩", "≪", "≫", "≬", "≭", "≮", "≯", "≰", "≱", "≲", "≳", "≴", "≵", "≶", "≷", "≸", "≹", "≺", "≻", "≼", "≽", "≾", "≿", "∞", "√", "¼", "½", "¾", "¹", "²", "³", "µ", "¬"],
  },
  "extended-latin": {
    name: "Extended Latin",
    characters: ["À", "Á", "Â", "Ã", "Ä", "Å", "Æ", "Ç", "È", "É", "Ê", "Ë", "Ì", "Í", "Î", "Ï", "Ð", "Ñ", "Ò", "Ó", "Ô", "Õ", "Ö", "×", "Ø", "Ù", "Ú", "Û", "Ü", "Ý", "Þ", "ß", "à", "á", "â", "ã", "ä", "å", "æ", "ç", "è", "é", "ê", "ë", "ì", "í", "î", "ï", "ð", "ñ", "ò", "ó", "ô", "õ", "ö", "÷", "ø", "ù", "ú", "û", "ü", "ý", "þ", "ÿ"],
  },
  symbols: {
    name: "Symbols",
    characters: ["¡", "¿", "‽", "‼", "⁇", "⁈", "⁉", "※", "‾", "‿", "⁀", "⁁", "⁂", "⁃"],
  },
  arrows: {
    name: "Arrows",
    characters: ["←", "↑", "→", "↓", "↔", "↕", "↖", "↗", "↘", "↙", "↚", "↛", "↜", "↝", "↞", "↟", "↠", "↡", "↢", "↣", "↤", "↥", "↦", "↧", "↨", "↩", "↪", "↫", "↬", "↭", "↮", "↯", "↰", "↱", "↲", "↳", "↴", "↵", "↶", "↷", "↸", "↹", "↺", "↻", "↼", "↽", "↾", "↿", "⇀", "⇁", "⇂", "⇃", "⇄", "⇅", "⇆", "⇇", "⇈", "⇉", "⇊", "⇋", "⇌", "⇍", "⇎", "⇏", "⇐", "⇑", "⇒", "⇓", "⇔", "⇕", "⇖", "⇗", "⇘", "⇙", "⇚", "⇛", "⇜", "⇝", "⇞", "⇟", "⇠", "⇡", "⇢", "⇣", "⇤", "⇥", "⇦", "⇧", "⇨", "⇩", "⇪", "⇫", "⇬", "⇭", "⇮", "⇯", "⇰", "⇱", "⇲", "⇳", "⇴", "⇵", "⇶", "⇷", "⇸", "⇹", "⇺", "⇻", "⇼", "⇽", "⇾", "⇿"],
  },
};

const descriptions: Record<string, string> = {
  "€": "euro", "£": "pound", "¥": "yen", "¢": "cent", "₹": "rupee", "₽": "ruble", "₩": "won", "₿": "bitcoin",
  '"': "quote", "'": "apostrophe", "«": "left angle quote", "»": "right angle quote",
  "©": "copyright", "®": "registered", "™": "trademark", "°": "degree", "§": "section", "¶": "paragraph",
  "†": "dagger", "‡": "double dagger", "•": "bullet", "‰": "per mille", "′": "prime", "″": "double prime",
  "+": "plus", "-": "minus", "×": "multiplication", "÷": "division", "=": "equals", "≠": "not equal",
  "≈": "approximately", "≡": "identical", "≤": "less or equal", "≥": "greater or equal", "±": "plus minus",
  "À": "a grave", "Á": "a acute", "Â": "a circumflex", "Ã": "a tilde", "Ä": "a diaeresis", "Ç": "c cedilla",
  "È": "e grave", "É": "e acute", "Ê": "e circumflex", "Ë": "e diaeresis",
  "è": "e grave", "é": "e acute", "ê": "e circumflex", "ë": "e diaeresis",
  "Ñ": "n tilde", "ñ": "n tilde", "Ü": "u diaeresis", "ü": "u diaeresis",
  "←": "left arrow", "↑": "up arrow", "→": "right arrow", "↓": "down arrow", "↔": "left right arrow",
  "—": "em dash", "–": "en dash", "…": "ellipsis", "·": "middle dot",
  "∞": "infinity", "√": "square root", "¼": "one quarter", "½": "one half", "¾": "three quarters",
  "¹": "superscript one", "²": "superscript two", "³": "superscript three", "µ": "micro sign", "¬": "not sign",
  "‹": "single left angle quote", "›": "single right angle quote", "„": "double low quote", "‚": "single low quote",
};

// Module-level flag
let isDialogOpen = false;
const DARK_THEME_SELECTOR = '[data-theme="dark"], .dark, .editora-theme-dark';

const getElementForNode = (node: Node | null): HTMLElement | null => {
  if (!node) return null;
  return node.nodeType === Node.ELEMENT_NODE ? node as HTMLElement : node.parentElement;
};

const getEditorContentFromSelection = (): HTMLElement | null => {
  const selection = activeSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const anchorElement = getElementForNode(selection.getRangeAt(0).startContainer);
  return (anchorElement?.closest('.rte-content, .editora-content, [contenteditable="true"]') as HTMLElement | null) || null;
};

const getSelectionRangeInContent = (editorContent: HTMLElement): Range | null => {
  const selection = activeSelection();
  if (!selection || selection.rangeCount === 0) return null;

  const range = selection.getRangeAt(0);
  if (!editorContent.contains(range.startContainer) || !editorContent.contains(range.endContainer)) {
    return null;
  }

  return range.cloneRange();
};

const createRangeAtEnd = (editorContent: HTMLElement): Range => {
  const range = document.createRange();
  range.selectNodeContents(editorContent);
  range.collapse(false);
  return range;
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

const isDarkThemeContext = (editorContent?: HTMLElement | null): boolean => {
  const source = editorContent || getEditorContentFromSelection();
  if (!source) return false;
  return Boolean(source.closest(DARK_THEME_SELECTOR));
};

/**
 * Inject dialog styles into document head
 */
const injectStyles = (): void => {
  if (typeof document === 'undefined') return;
  const styleId = 'special-characters-plugin-styles';
  if (document.getElementById(styleId)) return;
  
  const style = createStyleElement();
  style.id = styleId;
  style.textContent = `
    .special-characters-overlay {
      --rte-sc-overlay-bg: rgba(15, 23, 36, 0.56);
      --rte-sc-dialog-bg: #ffffff;
      --rte-sc-dialog-text: #101828;
      --rte-sc-border: #d6dbe4;
      --rte-sc-subtle-bg: #f7f9fc;
      --rte-sc-subtle-hover: #eef2f7;
      --rte-sc-muted-text: #5f6b7d;
      --rte-sc-accent: #1560e8;
      --rte-sc-accent-strong: #165fd6;
      --rte-sc-ring: rgba(31, 117, 254, 0.18);
      --rte-picker-dialog-width: min(640px, 96vw);
      --rte-picker-dialog-max-height: min(560px, 86vh);
      --rte-picker-dialog-radius: 12px;
      --rte-picker-search-wrap-padding: 12px;
      --rte-picker-search-height: 38px;
      --rte-picker-search-font-size: 13px;
      --rte-picker-search-radius: 8px;
      --rte-picker-tabs-width: 156px;
      --rte-picker-tab-padding-y: 10px;
      --rte-picker-tab-padding-x: 12px;
      --rte-picker-tab-font-size: 13px;
      --rte-picker-grid-padding: 12px;
      --rte-picker-grid-gap: 6px;
      --rte-picker-cell-size: 34px;
      --rte-picker-cell-font-size: 17px;
      --rte-picker-cell-radius: 7px;
      --rte-picker-mobile-tab-min-width: 82px;
      --rte-picker-mobile-cell-size: 32px;
      --rte-picker-mobile-grid-gap: 5px;
      --rte-picker-mobile-dialog-max-height: 88vh;
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      background-color: var(--rte-sc-overlay-bg);
      backdrop-filter: blur(2px);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 10000;
      padding: 16px;
      box-sizing: border-box;
    }

    .special-characters-overlay.rte-ui-theme-dark {
      --rte-sc-overlay-bg: rgba(2, 8, 20, 0.72);
      --rte-sc-dialog-bg: var(--editora-page-menu, #202938);
      --rte-sc-dialog-text: var(--editora-page-text, #e8effc);
      --rte-sc-border: var(--editora-page-field-border, #49566c);
      --rte-sc-subtle-bg: var(--editora-page-menu, #2a3444);
      --rte-sc-subtle-hover: var(--editora-page-button-hover, #344256);
      --rte-sc-muted-text: var(--editora-page-text, #a5b1c5);
      --rte-sc-accent: #1f6feb;
      --rte-sc-accent-strong: #4598f4;
      --rte-sc-ring: rgba(88, 166, 255, 0.22);
    }

    .special-characters-dialog {
      background: var(--rte-sc-dialog-bg);
      color: var(--rte-sc-dialog-text);
      border: 1px solid var(--rte-sc-border);
      border-radius: var(--rte-picker-dialog-radius);
      box-shadow: 0 24px 48px rgba(10, 15, 24, 0.28);
      width: var(--rte-picker-dialog-width);
      max-height: var(--rte-picker-dialog-max-height);
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }

    .special-characters-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 16px 20px;
      border-bottom: 1px solid var(--rte-sc-border);
      background: linear-gradient(180deg, rgba(127, 154, 195, 0.08) 0%, rgba(127, 154, 195, 0) 100%);
    }

    .special-characters-header h2 {
      margin: 0;
      font-size: 18px;
      font-weight: 600;
      color: var(--rte-sc-dialog-text);
    }

    .special-characters-close {
      background: none;
      border: none;
      font-size: 24px;
      cursor: pointer;
      color: var(--rte-sc-muted-text);
      padding: 0;
      width: 32px;
      height: 32px;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 8px;
      transition: background-color 0.16s ease, color 0.16s ease;
    }

    .special-characters-close:hover {
      background-color: var(--rte-sc-subtle-hover);
      color: var(--rte-sc-dialog-text);
    }

    .special-characters-content {
      display: flex;
      flex: 1;
      overflow: hidden;
    }

    .special-characters-main-content {
      flex: 1;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      min-width: 0;
    }

    .special-characters-search {
      padding: var(--rte-picker-search-wrap-padding) var(--rte-picker-search-wrap-padding) 0 var(--rte-picker-search-wrap-padding);
    }

    .special-characters-search-input {
      width: 100%;
      height: var(--rte-picker-search-height);
      padding: 8px 12px;
      border: 1px solid var(--rte-sc-border);
      border-radius: var(--rte-picker-search-radius);
      font-size: var(--rte-picker-search-font-size);
      color: var(--rte-sc-dialog-text);
      background-color: var(--rte-sc-subtle-bg);
      transition: border-color 0.2s ease, box-shadow 0.2s ease;
      box-sizing: border-box;
    }

    .special-characters-search-input::placeholder {
      color: var(--rte-sc-muted-text);
    }

    .special-characters-search-input:focus {
      outline: none;
      border-color: var(--rte-sc-accent);
      box-shadow: 0 0 0 3px var(--rte-sc-ring);
    }

    .special-characters-tabs {
      display: flex;
      flex-direction: column;
      width: var(--rte-picker-tabs-width);
      border-right: 1px solid var(--rte-sc-border);
      background-color: var(--rte-sc-subtle-bg);
      overflow-y: auto;
    }

    .special-characters-tab {
      padding: var(--rte-picker-tab-padding-y) var(--rte-picker-tab-padding-x);
      border: none;
      background: none;
      text-align: left;
      cursor: pointer;
      font-size: var(--rte-picker-tab-font-size);
      color: var(--rte-sc-muted-text);
      border-bottom: 1px solid var(--rte-sc-border);
      transition: all 0.2s ease;
      line-height: 1.25;
    }

    .special-characters-tab:hover {
      background-color: var(--rte-sc-subtle-hover);
      color: var(--rte-sc-dialog-text);
    }

    .special-characters-tab.active {
      background-color: var(--rte-sc-accent);
      color: #fff;
      font-weight: 500;
    }

    .special-characters-grid {
      padding: var(--rte-picker-grid-padding);
      overflow-y: auto;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(var(--rte-picker-cell-size), 1fr));
      gap: var(--rte-picker-grid-gap);
      contain: content;
    }

    .special-characters-item {
      width: var(--rte-picker-cell-size);
      height: var(--rte-picker-cell-size);
      display: flex;
      align-items: center;
      justify-content: center;
      border: 1px solid var(--rte-sc-border);
      background: var(--rte-sc-subtle-bg);
      border-radius: var(--rte-picker-cell-radius);
      cursor: pointer;
      font-size: var(--rte-picker-cell-font-size);
      transition: all 0.2s ease;
      color: var(--rte-sc-dialog-text);
    }

    .special-characters-item:hover {
      background-color: var(--rte-sc-accent);
      border-color: var(--rte-sc-accent);
      color: #fff;
      transform: scale(1.05);
    }

    .special-characters-item:active {
      transform: scale(0.95);
    }

    .special-characters-no-results {
      grid-column: 1 / -1;
      text-align: center;
      color: var(--rte-sc-muted-text);
      font-size: 14px;
      padding: 40px 20px;
      background-color: var(--rte-sc-subtle-bg);
      border-radius: 8px;
      border: 1px solid var(--rte-sc-border);
    }

    @media (max-width: 768px) {
      .special-characters-dialog {
        width: 96%;
        max-height: var(--rte-picker-mobile-dialog-max-height);
      }

      .special-characters-content {
        flex-direction: column;
      }

      .special-characters-tabs {
        width: 100%;
        border-right: none;
        border-bottom: 1px solid var(--rte-sc-border);
        flex-direction: row;
        overflow-x: auto;
        /* As a column-flex child with overflow set it would shrink below its
           content height when the dialog is short, clipping the tab labels. */
        flex-shrink: 0;
      }

      .special-characters-tab {
        border-bottom: none;
        border-right: 1px solid var(--rte-sc-border);
        white-space: nowrap;
        min-width: var(--rte-picker-mobile-tab-min-width);
        /* The row scrolls sideways: a tab shrunk to the minimum let a longer label run into the next one. */
        flex-shrink: 0;
      }

      .special-characters-grid {
        grid-template-columns: repeat(auto-fill, minmax(var(--rte-picker-mobile-cell-size), 1fr));
        gap: var(--rte-picker-mobile-grid-gap);
      }

      .special-characters-item {
        width: var(--rte-picker-mobile-cell-size);
        height: var(--rte-picker-mobile-cell-size);
        font-size: 16px;
      }
    }
  `;
  
  document.head.appendChild(style);
};

/**
 * Insert character at cursor position
 */
const insertCharacter = (
  character: string,
  editorContent: HTMLElement | null | undefined,
  savedRange: Range | null,
): void => {
  const targetEditor = editorContent || getEditorContentFromSelection();
  if (!targetEditor) return;

  const range = savedRange && targetEditor.contains(savedRange.commonAncestorContainer)
    ? savedRange
    : createRangeAtEnd(targetEditor);
  const beforeHTML = targetEditor.innerHTML;

  range.deleteContents();
  const textNode = document.createTextNode(character);
  range.insertNode(textNode);
  range.setStartAfter(textNode);
  range.setEndAfter(textNode);

  const selection = activeSelection();
  if (selection) {
    selection.removeAllRanges();
    selection.addRange(range);
  }

  const afterHTML = targetEditor.innerHTML;
  recordDomHistoryTransaction(targetEditor, beforeHTML, afterHTML);
  targetEditor.dispatchEvent(new window.Event('input', { bubbles: true }));
  targetEditor.focus();
};

/**
 * Show special characters dialog
 */
const showSpecialCharactersDialog = (editorContent?: HTMLElement | null): void => {
  if (typeof window === 'undefined' || isDialogOpen) return;
  
  isDialogOpen = true;
  injectStyles();
  const targetEditorContent = editorContent || getEditorContentFromSelection();
  const savedRange = targetEditorContent ? getSelectionRangeInContent(targetEditorContent) : null;

  let activeTab: CharacterCategory = 'all';
  let searchQuery = '';
  let searchDebounceTimer: number | null = null;

  // Create overlay
  const overlay = document.createElement('div');
  initDialogOverlay(overlay);
  overlay.className = 'special-characters-overlay';
  if (isDarkThemeContext(editorContent)) {
    overlay.classList.add('rte-ui-theme-dark');
  }

  // Create dialog
  const dialog = document.createElement('div');
  dialog.className = 'special-characters-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');

  dialog.innerHTML = `
    <div class="special-characters-header">
      <h2>Insert Special Characters</h2>
      <button type="button" class="special-characters-close">×</button>
    </div>
    <div class="special-characters-content">
      <div class="special-characters-tabs">
        ${(Object.keys(characterSets) as CharacterCategory[]).map(category => `
          <button type="button" class="special-characters-tab ${activeTab === category ? 'active' : ''}" data-category="${category}">
            ${characterSets[category].name}
          </button>
        `).join('')}
      </div>
      <div class="special-characters-main-content">
        <div class="special-characters-search">
          <input
            type="text"
            placeholder="Search characters..."
            class="special-characters-search-input"
          >
        </div>
        <div class="special-characters-grid"></div>
      </div>
    </div>
  `;

  const tabsContainer = dialog.querySelector('.special-characters-tabs') as HTMLElement | null;
  const grid = dialog.querySelector('.special-characters-grid') as HTMLElement | null;
  const searchInput = dialog.querySelector('.special-characters-search-input') as HTMLInputElement | null;
  const closeBtn = dialog.querySelector('.special-characters-close') as HTMLElement | null;

  const getFilteredCharacters = (): string[] => (
    characterSets[activeTab].characters.filter((char) => {
      if (!searchQuery.trim()) return true;
      const query = searchQuery.toLowerCase();
      return char.toLowerCase().includes(query)
        || (descriptions[char] || '').toLowerCase().includes(query);
    })
  );

  const renderTabs = (): void => {
    tabsContainer?.querySelectorAll('.special-characters-tab').forEach((tab) => {
      tab.classList.toggle('active', tab.getAttribute('data-category') === activeTab);
    });
  };

  const renderGrid = (): void => {
    if (!grid) return;
    const currentCharacters = getFilteredCharacters();
    grid.textContent = '';
    if (currentCharacters.length === 0) {
      const emptyState = document.createElement('div');
      emptyState.className = 'special-characters-no-results';
      emptyState.textContent = `No characters found for "${searchQuery}"`;
      grid.appendChild(emptyState);
      return;
    }

    currentCharacters.forEach((char) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'special-characters-item';
      button.dataset.char = char;
      button.title = descriptions[char] || char;
      button.textContent = char;
      grid.appendChild(button);
    });
  };

  const closeDialog = () => {
    if (searchDebounceTimer !== null) {
      window.clearTimeout(searchDebounceTimer);
      searchDebounceTimer = null;
    }
    if (overlay.parentNode) {
      overlay.parentNode.removeChild(overlay);
    }
    isDialogOpen = false;
    document.removeEventListener('keydown', handleEscape, true);
  };

  const handleEscape = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeDialog();
    }
  };

  closeBtn?.addEventListener('click', closeDialog);

  tabsContainer?.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    const tab = target.closest('.special-characters-tab') as HTMLElement | null;
    if (!tab) return;
    const category = tab.getAttribute('data-category') as CharacterCategory | null;
    if (!category || activeTab === category) return;
    activeTab = category;
    renderTabs();
    renderGrid();
  });

  searchInput?.addEventListener('input', (event) => {
    searchQuery = (event.target as HTMLInputElement).value;
    if (searchDebounceTimer !== null) {
      window.clearTimeout(searchDebounceTimer);
    }
    searchDebounceTimer = window.setTimeout(() => {
      searchDebounceTimer = null;
      renderGrid();
    }, 90);
  });

  grid?.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    const item = target.closest('.special-characters-item') as HTMLElement | null;
    if (!item) return;
    const char = item.dataset.char;
    if (!char) return;
    insertCharacter(char, targetEditorContent, savedRange);
    closeDialog();
  });

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) {
      closeDialog();
    }
  });

  document.addEventListener('keydown', handleEscape, true);

  renderTabs();
  renderGrid();
  overlay.appendChild(dialog);
  mountOverlay(overlay);
  requestAnimationFrame(() => searchInput?.focus());
};

export const SpecialCharactersPlugin = (): Plugin => ({
  name: 'specialCharacters',
  
  toolbar: [{
    label: 'Special Characters',
    command: 'insertSpecialCharacter',
    icon: '<svg width="24" height="24" viewBox="0 0 24 24" focusable="false"><path d="M15 18h4l1-2v4h-6v-3.3l1.4-1a6 6 0 0 0 1.8-2.9 6.3 6.3 0 0 0-.1-4.1 5.8 5.8 0 0 0-3-3.2c-.6-.3-1.3-.5-2.1-.5a5.1 5.1 0 0 0-3.9 1.8 6.3 6.3 0 0 0-1.3 6 6.2 6.2 0 0 0 1.8 3l1.4.9V20H4v-4l1 2h4v-.5l-2-1L5.4 15A6.5 6.5 0 0 1 4 11c0-1 .2-1.9.6-2.7A7 7 0 0 1 6.3 6C7.1 5.4 8 5 9 4.5c1-.3 2-.5 3.1-.5a8.8 8.8 0 0 1 5.7 2 7 7 0 0 1 1.7 2.3 6 6 0 0 1 .2 4.8c-.2.7-.6 1.3-1 1.9a7.6 7.6 0 0 1-3.6 2.5v.5Z" fill-rule="evenodd"></path></svg>'
  }],
  
  commands: {
    insertSpecialCharacter: (_args, context) => {
      const editorContent = context?.contentElement instanceof HTMLElement
        ? context.contentElement
        : getEditorContentFromSelection();
      showSpecialCharactersDialog(editorContent);
      return true;
    }
  },
  
  keymap: {
    'Mod-Shift-Alt-s': 'insertSpecialCharacter',
  }
});
