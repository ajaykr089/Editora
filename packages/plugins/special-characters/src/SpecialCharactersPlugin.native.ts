import type { UiDialog } from '../../shared/uiDialog';
import { openPicker } from '../../shared/uiPicker';
import type { Plugin } from '@editora/core';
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

let openCharacters: UiDialog | null = null;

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
  if (typeof window === 'undefined') return;
  openCharacters?.close();
  const content = editorContent || getEditorContentFromSelection();
  const savedRange = content ? getSelectionRangeInContent(content) : null;

  openCharacters = openPicker({
    source: content,
    title: 'Insert Special Character',
    name: 'special-characters',
    categories: (Object.keys(characterSets) as CharacterCategory[]).map((id) => ({ id, name: characterSets[id].name, items: characterSets[id].characters })),
    describe: (character) => descriptions[character] || '',
    searchLabel: 'Search characters',
    itemData: 'char',
    itemSize: 18,
    onPick: (character) => insertCharacter(character, content, savedRange),
    onClosed: () => {
      openCharacters = null;
    },
  });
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
